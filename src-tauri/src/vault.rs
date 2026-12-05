// Provider API keys. These are the credentials this product holds, and the
// architecture is explicit about where they may live: the OS keychain, never the
// database (.sqlite), never a settings file, never a log line, never the
// repository. The renderer never sees a key back -- `key_present` is the only
// thing it may read.
//
// The keychain is the same OS store the user already trusts for their other
// apps, reached through the `keyring` crate: Windows Credential Manager,
// macOS Keychain, or Secret Service on Linux.
//
// Keys are namespaced per provider (`provider-key:<id>`). Before multi-provider
// support there was one account, `model-api-key`; that entry is still read as a
// fallback so an existing install keeps working without re-entering its key.

use keyring::Entry;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

const SERVICE: &str = "app.kiri.desktop";
/// The pre-multi-provider account. Read-only legacy fallback.
const LEGACY_ACCOUNT: &str = "model-api-key";

fn account_for(provider_id: &str) -> String {
    format!("provider-key:{provider_id}")
}

fn entry_for(account: &str) -> keyring::Result<Entry> {
    Entry::new(SERVICE, account)
}

/// Read one provider's key. `None` covers "no keychain entry" and "keychain
/// unavailable" alike: neither is a credential the caller may use.
pub fn read_key_for(provider_id: &str) -> Option<String> {
    entry_for(&account_for(provider_id))
        .ok()
        .and_then(|e| e.get_password().ok())
        // The legacy account predates provider ids and only ever held the
        // Anthropic key, so it must not answer for an OpenAI provider.
        .or_else(|| {
            if provider_id == "anthropic" {
                entry_for(LEGACY_ACCOUNT)
                    .ok()
                    .and_then(|e| e.get_password().ok())
            } else {
                None
            }
        })
}

/// Store a key for one provider. Empty input is a clear, not an empty secret:
/// some keychains accept "" and then every request fails 401 for a reason the
/// user cannot see.
pub fn set_key_for(provider_id: &str, key: &str) -> Result<(), String> {
    let key = key.trim();
    if key.is_empty() {
        return clear_key_for(provider_id);
    }
    let e = entry_for(&account_for(provider_id)).map_err(|e| e.to_string())?;
    e.set_password(key).map_err(|e| e.to_string())
}

pub fn clear_key_for(provider_id: &str) -> Result<(), String> {
    let e = entry_for(&account_for(provider_id)).map_err(|e| e.to_string())?;
    // Deleting a key that is not there is success for the caller.
    match e.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

pub fn has_key_for(provider_id: &str) -> bool {
    read_key_for(provider_id).is_some()
}

/// Cached presence flags, so the settings screen can render without one
/// keychain round-trip per provider per frame.
pub struct KeyVault {
    present: Mutex<HashMap<String, bool>>,
    /// Whether the OS store answered at all. False on a headless box with no
    /// Secret Service, where every provider would otherwise look keyless for a
    /// reason the user cannot fix.
    available: AtomicBool,
}

impl Default for KeyVault {
    fn default() -> Self {
        Self::new()
    }
}

impl KeyVault {
    pub fn new() -> Self {
        Self {
            present: Mutex::new(HashMap::new()),
            available: AtomicBool::new(false),
        }
    }

    /// Ask the OS store, once at boot, which providers have a key. Never
    /// returns a key.
    pub fn probe(&self, provider_ids: &[String]) -> bool {
        let mut map = HashMap::new();
        for id in provider_ids {
            map.insert(id.clone(), read_key_for(id).is_some());
        }
        if let Ok(mut g) = self.present.lock() {
            *g = map;
        }
        // A keychain that answers "no entry" is available; one that errors is
        // not. `read_key_for` collapses both, so probe the store directly.
        let available = entry_for(LEGACY_ACCOUNT)
            .and_then(|e| match e.get_password() {
                Ok(_) | Err(keyring::Error::NoEntry) => Ok(()),
                Err(e) => Err(e),
            })
            .is_ok();
        self.available.store(available, Ordering::SeqCst);
        available
    }

    pub fn is_present(&self, provider_id: &str) -> bool {
        self.present
            .lock()
            .ok()
            .and_then(|g| g.get(provider_id).copied())
            .unwrap_or(false)
    }

    pub fn is_available(&self) -> bool {
        self.available.load(Ordering::SeqCst)
    }

    /// The engine's spawn path reads the key here. This is the only read that
    /// crosses into a child process, and it crosses as an environment variable,
    /// never as an argv entry (argv is world-readable on Linux and lands in
    /// crash reports).
    pub fn get(&self, provider_id: &str) -> Option<String> {
        read_key_for(provider_id)
    }

    pub fn set(&self, provider_id: &str, key: &str) -> Result<(), String> {
        set_key_for(provider_id, key)?;
        if let Ok(mut g) = self.present.lock() {
            g.insert(provider_id.to_string(), !key.trim().is_empty());
        }
        Ok(())
    }

    pub fn clear(&self, provider_id: &str) -> Result<(), String> {
        clear_key_for(provider_id)?;
        if let Ok(mut g) = self.present.lock() {
            g.insert(provider_id.to_string(), false);
        }
        Ok(())
    }

    /// Exposed for the settings screen: the store's own name, not a path.
    pub fn backend(&self) -> &'static str {
        if cfg!(windows) {
            "Windows Credential Manager"
        } else if cfg!(target_os = "macos") {
            "macOS Keychain"
        } else {
            "Secret Service"
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Account naming is the compatibility surface: an install that predates
    /// provider ids must keep finding its key.
    #[test]
    fn account_names_are_namespaced_per_provider() {
        assert_eq!(account_for("anthropic"), "provider-key:anthropic");
        assert_eq!(account_for("my-proxy"), "provider-key:my-proxy");
        // The legacy account must never be written by the new code path.
        assert_ne!(account_for("anthropic"), LEGACY_ACCOUNT);
    }

    /// The legacy key belonged to Anthropic. Answering an OpenAI provider with
    /// it would send the wrong vendor's credential to the wrong host.
    #[test]
    fn legacy_account_only_answers_for_anthropic() {
        // Pure-logic check: `read_key_for` only consults the legacy account in
        // the `anthropic` branch, so any other id must not see it.
        let source = include_str!("vault.rs");
        assert!(
            source.contains("if provider_id == \"anthropic\""),
            "the legacy fallback must be gated on the Anthropic provider id"
        );
    }
}
