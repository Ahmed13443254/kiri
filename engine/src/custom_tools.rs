// Lightweight project & user custom tools loaded from:
//   ~/.kiri/tools.json
//   <cwd>/.kiri/tools.json
//
// Format: JSON array of { name, description, input_schema?, command, shell? }
// Exposed to the model as `custom__<name>` under the `Bash` permission gate.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::Path;
use std::sync::Arc;

use crate::runtime::Runtime;
use crate::tools::ToolResult;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomToolDef {
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default = "default_schema")]
    pub input_schema: Value,
    pub command: String,
    #[serde(default)]
    pub shell: Option<String>,
}

fn default_schema() -> Value {
    json!({
        "type": "object",
        "properties": {}
    })
}

fn read_file_tools(path: &Path) -> Vec<CustomToolDef> {
    let Ok(raw) = std::fs::read_to_string(path) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<CustomToolDef>>(&raw).unwrap_or_default()
}

pub fn load_all(cwd: &Path) -> Vec<CustomToolDef> {
    let mut out = Vec::new();
    if let Some(h) = dirs::home_dir() {
        out.extend(read_file_tools(&h.join(".kiri").join("tools.json")));
    }
    out.extend(read_file_tools(&cwd.join(".kiri").join("tools.json")));
    out
}

pub async fn call_tool(rt: &Arc<Runtime>, full: &str, input: &Value) -> ToolResult {
    let short = full.strip_prefix("custom__").unwrap_or(full);
    let defs = load_all(&rt.cwd());
    let Some(def) = defs.into_iter().rev().find(|d| d.name == short) else {
        return ToolResult::err(format!("custom tool not found: {full}"));
    };

    let mut cmd_str = def.command.clone();
    if let Value::Object(map) = input {
        for (k, v) in map {
            let val_str = match v {
                Value::String(s) => s.clone(),
                other => other.to_string(),
            };
            cmd_str = cmd_str.replace(&format!("{{{{{k}}}}}"), &val_str);
        }
    }

    let shell = def.shell.unwrap_or_else(|| {
        if cfg!(windows) {
            "powershell".to_string()
        } else {
            "bash".to_string()
        }
    });

    let mut cmd = if shell == "powershell" {
        let mut c = tokio::process::Command::new("powershell");
        c.args(["-NoProfile", "-Command", &cmd_str]);
        c
    } else {
        let mut c = tokio::process::Command::new(&shell);
        c.args(["-lc", &cmd_str]);
        c
    };

    cmd.current_dir(rt.cwd())
        .env("KIRI_TOOL_NAME", short)
        .env("KIRI_TOOL_INPUT", input.to_string());

    match tokio::time::timeout(std::time::Duration::from_secs(60), cmd.output()).await {
        Ok(Ok(out)) => {
            let stdout = String::from_utf8_lossy(&out.stdout).to_string();
            let stderr = String::from_utf8_lossy(&out.stderr).to_string();
            let combined = if stderr.trim().is_empty() {
                stdout
            } else if stdout.trim().is_empty() {
                stderr
            } else {
                format!("{stdout}\n{stderr}")
            };
            if out.status.success() {
                ToolResult::text(combined)
            } else {
                ToolResult::err(format!(
                    "exit {}: {}",
                    out.status.code().unwrap_or(-1),
                    combined
                ))
            }
        }
        Ok(Err(e)) => ToolResult::err(format!("custom tool spawn failed: {e}")),
        Err(_) => ToolResult::err("custom tool timed out after 60s"),
    }
}
