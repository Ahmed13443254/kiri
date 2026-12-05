// Service providers: the endpoints kiri can talk to.
//
// This module owns the `providers` table and the `active_provider` key in
// `host_settings`. It never touches a credential — keys live in the OS keychain
// (see `crate::vault`) under `provider-key:<id>` — so nothing here can leak one.
//
// The shape is deliberately flat and boring. A provider is four strings and a
// list of model ids; that is what makes "add any provider" a two-minute job for
// the user rather than a plugin architecture for the maintainer.

use anyhow::{Context, Result};
use rusqlite::{params, Connection};
use serde_json::{json, Value};

/// The two wire protocols kiri speaks. Anything that is not Anthropic-shaped is
/// treated as OpenAI chat-completions, which is what every "compatible" gateway
/// (OpenRouter, Groq, Together, vLLM, LM Studio, Ollama's OpenAI mode, …)
/// implements.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProviderKind {
    Anthropic,
    OpenAi,
}

impl ProviderKind {
    pub fn parse(s: &str) -> Self {
        match s.trim().to_ascii_lowercase().as_str() {
            "openai" | "openai-compatible" | "openai_compatible" | "compat" => Self::OpenAi,
            _ => Self::Anthropic,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Anthropic => "anthropic",
            Self::OpenAi => "openai",
        }
    }
}

#[derive(Debug, Clone)]
pub struct Provider {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub base_url: String,
    pub default_model: String,
    /// `[{"id": "...", "label": "..."}]`. Kept as raw JSON: the renderer owns
    /// the shape and the host has no reason to re-validate a model label.
    pub models: Value,
    pub is_builtin: bool,
}

impl Provider {
    pub fn kind_enum(&self) -> ProviderKind {
        ProviderKind::parse(&self.kind)
    }

    /// The renderer's view. `key_present` is injected by the command layer,
    /// which is the only place that may ask the keychain.
    pub fn to_json(&self, key_present: bool) -> Value {
        json!({
            "id": self.id,
            "name": self.name,
            "kind": self.kind,
            "base_url": self.base_url,
            "default_model": self.default_model,
            "models": self.models,
            "is_builtin": self.is_builtin,
            "key_present": key_present,
        })
    }
}

fn row_to_provider(r: &rusqlite::Row) -> rusqlite::Result<Provider> {
    let models_text: String = r.get(5)?;
    Ok(Provider {
        id: r.get(0)?,
        name: r.get(1)?,
        kind: r.get(2)?,
        base_url: r.get(3)?,
        default_model: r.get(4)?,
        models: serde_json::from_str(&models_text).unwrap_or_else(|_| json!([])),
        is_builtin: r.get::<_, i64>(6)? != 0,
    })
}

const COLUMNS: &str = "id, name, kind, base_url, default_model, models, is_builtin";

pub fn list(conn: &Connection) -> Result<Vec<Provider>> {
    let mut st = conn.prepare(&format!(
        "select {COLUMNS} from providers order by is_builtin desc, name collate nocase"
    ))?;
    let rows = st.query_map([], row_to_provider)?;
    Ok(rows.filter_map(|r| r.ok()).collect())
}

pub fn get(conn: &Connection, id: &str) -> Result<Option<Provider>> {
    Ok(conn
        .query_row(
            &format!("select {COLUMNS} from providers where id = ?1"),
            [id],
            row_to_provider,
        )
        .ok())
}

pub fn count(conn: &Connection) -> Result<i64> {
    Ok(conn.query_row("select count(*) from providers", [], |r| r.get(0))?)
}

/// Insert or update a provider. The id is the caller's, so the renderer can
/// round-trip a row it was given without inventing a second identity scheme.
pub fn upsert(conn: &Connection, p: &Provider) -> Result<()> {
    if p.id.trim().is_empty() {
        anyhow::bail!("provider id is required");
    }
    if p.name.trim().is_empty() {
        anyhow::bail!("provider name is required");
    }
    if !p.base_url.starts_with("http://") && !p.base_url.starts_with("https://") {
        anyhow::bail!("provider base_url must be an http(s) URL");
    }
    let models = p.models.to_string();
    conn.execute(
        "insert into providers (id, name, kind, base_url, default_model, models, is_builtin)
         values (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         on conflict(id) do update set
             name = excluded.name,
             kind = excluded.kind,
             base_url = excluded.base_url,
             default_model = excluded.default_model,
             models = excluded.models,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')",
        params![
            p.id,
            p.name,
            ProviderKind::parse(&p.kind).as_str(),
            // One trailing slash would produce `https://x//v1/messages`.
            p.base_url.trim_end_matches('/'),
            p.default_model,
            models,
            if p.is_builtin { 1 } else { 0 },
        ],
    )
    .context("write provider")?;
    // Re-adding a provider by the same id is an explicit "I want this back";
    // drop the tombstone so a future seed does not consider it deleted.
    conn.execute(
        "delete from host_settings where key = ?1",
        [tombstone_key(&p.id)],
    )?;
    Ok(())
}

pub fn delete(conn: &Connection, id: &str) -> Result<()> {
    conn.execute("delete from providers where id = ?1", [id])?;
    // Leave a tombstone. `seed_builtin` runs on every launch, so without one a
    // user who deleted a built-in row would find it back the next time the app
    // started -- and would delete it again, forever. A tombstone is cheaper than
    // a `deleted_at` column and keeps the provider table's shape unchanged.
    conn.execute(
        "insert into host_settings (key, value) values (?1, '1')
         on conflict(key) do update set value = '1'",
        [tombstone_key(id)],
    )?;
    Ok(())
}

fn tombstone_key(id: &str) -> String {
    format!("provider_removed:{id}")
}

fn is_tombstoned(conn: &Connection, id: &str) -> bool {
    conn.query_row(
        "select 1 from host_settings where key = ?1",
        [tombstone_key(id)],
        |_| Ok(()),
    )
    .is_ok()
}

pub fn active_id(conn: &Connection) -> Option<String> {
    conn.query_row(
        "select value from host_settings where key = 'active_provider'",
        [],
        |r| r.get(0),
    )
    .ok()
}

/// Point the installation at a provider. Refuses an id that does not exist so a
/// stale renderer cannot leave the app pointing at nothing.
pub fn set_active(conn: &Connection, id: &str) -> Result<()> {
    let exists: bool = conn
        .query_row("select 1 from providers where id = ?1", [id], |_| Ok(()))
        .is_ok();
    if !exists {
        anyhow::bail!("no such provider: {id}");
    }
    conn.execute(
        "insert into host_settings (key, value) values ('active_provider', ?1)
         on conflict(key) do update set value = excluded.value",
        [id],
    )?;
    Ok(())
}

/// The active provider, falling back to the first row if the pointer dangles.
///
/// A deleted provider can leave `active_provider` naming a row that is gone
/// (crash between the two writes). Answering `None` there would make the app
/// look unconfigured; picking a survivor keeps it usable.
pub fn active(conn: &Connection) -> Result<Option<Provider>> {
    if let Some(id) = active_id(conn) {
        if let Some(p) = get(conn, &id)? {
            return Ok(Some(p));
        }
    }
    let all = list(conn)?;
    Ok(all.into_iter().next())
}

/// Seed the rows a fresh install starts with.
///
/// Idempotent, and it only ever adds: a user who renamed, re-pointed or deleted
/// a built-in row must not have it silently restored on the next launch.
///
/// The model ids are placeholders the user is expected to edit. Shipping a
/// curated catalogue would be a lie the moment a vendor renames a model, and
/// kiri's model field is free text precisely so that is a one-second fix.
pub fn seed_builtin(conn: &Connection) -> Result<()> {
    const SEEDS: &[(&str, &str, &str, &str, &str, &[(&str, &str)])] = &[
        (
            "anthropic",
            "Anthropic",
            "anthropic",
            "https://api.anthropic.com",
            "claude-sonnet-4-5",
            &[
                ("claude-sonnet-4-5", "Claude Sonnet 4.5"),
                ("claude-opus-4-5", "Claude Opus 4.5"),
                ("claude-haiku-4-5", "Claude Haiku 4.5"),
            ],
        ),
        (
            "openai",
            "OpenAI",
            "openai",
            "https://api.openai.com/v1",
            "gpt-5.1",
            &[("gpt-5.1", "GPT-5.1"), ("gpt-5-mini", "GPT-5 mini")],
        ),
    ];

    for (id, name, kind, base, default_model, models) in SEEDS {
        let exists: bool = conn
            .query_row("select 1 from providers where id = ?1", [id], |_| Ok(()))
            .is_ok();
        if exists || is_tombstoned(conn, id) {
            continue;
        }
        let models_json: Vec<Value> = models
            .iter()
            .map(|(mid, label)| json!({"id": mid, "label": label}))
            .collect();
        conn.execute(
            "insert into providers (id, name, kind, base_url, default_model, models, is_builtin)
             values (?1, ?2, ?3, ?4, ?5, ?6, 1)",
            params![
                id,
                name,
                kind,
                base,
                default_model,
                Value::Array(models_json).to_string()
            ],
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn memory_db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(include_str!("../../migrations/005_providers.sql"))
            .unwrap();
        conn
    }

    #[test]
    fn seed_is_idempotent_and_edits_survive() {
        let conn = memory_db();
        seed_builtin(&conn).unwrap();
        seed_builtin(&conn).unwrap();
        assert_eq!(count(&conn).unwrap(), 2, "seeding twice must not duplicate");

        // A user re-points the built-in Anthropic row at a proxy.
        let mut p = get(&conn, "anthropic").unwrap().unwrap();
        p.base_url = "https://proxy.internal/anthropic".into();
        upsert(&conn, &p).unwrap();

        // A later launch must not overwrite that edit.
        seed_builtin(&conn).unwrap();
        let after = get(&conn, "anthropic").unwrap().unwrap();
        assert_eq!(after.base_url, "https://proxy.internal/anthropic");
    }

    #[test]
    fn deleted_builtin_stays_deleted() {
        let conn = memory_db();
        seed_builtin(&conn).unwrap();
        delete(&conn, "openai").unwrap();
        seed_builtin(&conn).unwrap();
        assert!(
            get(&conn, "openai").unwrap().is_none(),
            "seeding must not resurrect a provider the user deleted"
        );
    }

    #[test]
    fn active_falls_back_when_pointer_dangles() {
        let conn = memory_db();
        seed_builtin(&conn).unwrap();
        set_active(&conn, "openai").unwrap();
        assert_eq!(active(&conn).unwrap().unwrap().id, "openai");

        // Simulate a crash between "delete the row" and "repoint the setting".
        delete(&conn, "openai").unwrap();
        let survivor = active(&conn).unwrap().expect("a survivor must be offered");
        assert_eq!(survivor.id, "anthropic");
    }

    #[test]
    fn set_active_rejects_unknown_id() {
        let conn = memory_db();
        seed_builtin(&conn).unwrap();
        assert!(set_active(&conn, "nope").is_err());
    }

    #[test]
    fn upsert_normalises_kind_and_trims_slash() {
        let conn = memory_db();
        let p = Provider {
            id: "groq".into(),
            name: "Groq".into(),
            kind: "openai-compatible".into(),
            base_url: "https://api.groq.com/openai/v1/".into(),
            default_model: "llama-3.3-70b".into(),
            models: json!([{"id": "llama-3.3-70b", "label": "Llama 3.3 70B"}]),
            is_builtin: false,
        };
        upsert(&conn, &p).unwrap();
        let got = get(&conn, "groq").unwrap().unwrap();
        // "compatible" spellings all collapse to the one stored value, so the
        // engine only ever has to understand two strings.
        assert_eq!(got.kind, "openai");
        assert_eq!(got.base_url, "https://api.groq.com/openai/v1");
        assert_eq!(got.models[0]["label"], "Llama 3.3 70B");
    }

    #[test]
    fn upsert_rejects_bad_input() {
        let conn = memory_db();
        let mut p = Provider {
            id: "x".into(),
            name: "X".into(),
            kind: "anthropic".into(),
            base_url: "file:///etc/passwd".into(),
            default_model: String::new(),
            models: json!([]),
            is_builtin: false,
        };
        assert!(upsert(&conn, &p).is_err(), "non-http base_url must be refused");
        p.base_url = "https://ok.example".into();
        p.name = "   ".into();
        assert!(upsert(&conn, &p).is_err(), "blank name must be refused");
    }
}
