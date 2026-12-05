// Provider probing, done by the engine rather than by the host.
//
// The host's architecture is explicit: no HTTP client, no socket, no listener.
// Adding `reqwest` here to answer "does this key work?" would break that on the
// one code path that handles a credential. Instead the host spawns the engine
// with `--probe`, hands it the key in the environment exactly as it does for a
// session, and reads back one JSON line.
//
// The probe writes nothing: no transcript, no log, no settings file. It exits
// after printing.

use serde_json::{json, Value};
use std::process::Stdio;
use std::time::Duration;
use tokio::io::AsyncReadExt;

use crate::db::providers::Provider;

/// How long a probe may take before the UI gets an answer.
///
/// Longer than the engine's own 20 s request timeout so the engine's message
/// ("request timed out", "authentication failed") wins over a generic one.
const PROBE_TIMEOUT: Duration = Duration::from_secs(30);

/// Run `kiri-engine --probe` and parse its one-line answer.
pub async fn probe(provider: &Provider, key: &str, model: &str) -> Value {
    match run(provider, key, model).await {
        Ok(v) => v,
        Err(e) => json!({
            "ok": false,
            "status": Value::Null,
            "message": format!("could not run the engine probe: {e}"),
            "models": [],
        }),
    }
}

async fn run(provider: &Provider, key: &str, model: &str) -> anyhow::Result<Value> {
    let mut cmd = crate::engine::child::probe_command(provider, key, model)?;
    let mut child = cmd
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        // A hung provider must not leave an orphan holding the pipe.
        .kill_on_drop(true)
        .spawn()?;

    let mut stdout = child.stdout.take().expect("piped stdout");
    let mut buf = Vec::new();
    let read = tokio::time::timeout(PROBE_TIMEOUT, stdout.read_to_end(&mut buf)).await;
    if read.is_err() {
        let _ = child.kill().await;
        return Ok(json!({
            "ok": false,
            "status": Value::Null,
            "message": "the provider did not answer within 30 seconds",
            "models": [],
        }));
    }

    // Reap the child so it does not linger as a zombie.
    let status = tokio::time::timeout(Duration::from_secs(5), child.wait())
        .await
        .ok()
        .and_then(|r| r.ok());

    let text = String::from_utf8_lossy(&buf);
    let line = text.lines().find(|l| l.trim_start().starts_with('{'));
    let Some(line) = line else {
        return Ok(json!({
            "ok": false,
            "status": Value::Null,
            "message": match status.and_then(|s| s.code()) {
                Some(code) => format!("the engine probe exited with code {code}"),
                None => "the engine probe produced no answer".to_string(),
            },
            "models": [],
        }));
    };
    Ok(serde_json::from_str(line).unwrap_or_else(|_| {
        json!({
            "ok": false,
            "status": Value::Null,
            "message": "the engine probe returned an unreadable answer",
            "models": [],
        })
    }))
}

/// The model ids the provider advertises. Empty on any failure: this is a
/// convenience for the picker, not a requirement for a working session.
pub async fn list_models(provider: &Provider, key: Option<&str>) -> Vec<Value> {
    let Some(key) = key else {
        return Vec::new();
    };
    let model = if provider.default_model.trim().is_empty() {
        provider
            .models
            .get(0)
            .and_then(|m| m.get("id"))
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string()
    } else {
        provider.default_model.clone()
    };
    let out = probe(provider, key, &model).await;
    out.get("models")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default()
}
