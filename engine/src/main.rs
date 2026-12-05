// kiri-engine: clean-room agent engine.
// Contract: newline-delimited JSON messages and nested control envelopes.
// Speaks newline-delimited JSON over stdin/stdout. Never binds a socket.

mod agent;
mod api;
mod api_openai;
mod cli;
mod compact;
mod custom_tools;
mod hooks;
mod memory;
mod out;
mod probe;
mod exec;
mod mcp;
mod prompt;
mod runtime;
mod permissions;
mod protocol;
mod session_state;
mod skills;
mod subagents;
mod tools;
mod workspaces;

use clap::Parser;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let cli = cli::Cli::parse();

    // Probe mode answers one question and exits: "do these credentials work?"
    // It runs before any session setup so a probe never writes a transcript, a
    // log line or a settings file.
    if cli.probe {
        let kind = cli
            .provider_kind
            .as_deref()
            .map(crate::api::ProviderKind::parse)
            .unwrap_or(crate::api::ProviderKind::Anthropic);
        let base = std::env::var("KIRI_BASE_URL")
            .or_else(|_| std::env::var("ANTHROPIC_BASE_URL"))
            .unwrap_or_else(|_| match kind {
                crate::api::ProviderKind::OpenAi => {
                    crate::api::DEFAULT_OPENAI_BASE.to_string()
                }
                crate::api::ProviderKind::Anthropic => crate::api::DEFAULT_BASE.to_string(),
            });
        let key = std::env::var("KIRI_PROVIDER_KEY")
            .or_else(|_| std::env::var("ANTHROPIC_API_KEY"))
            .unwrap_or_default();
        let model = cli
            .model
            .clone()
            .or_else(|| std::env::var("KIRI_MODEL").ok())
            .unwrap_or_default();
        let out = probe::run(kind, &base, &key, &model).await;
        println!("{}", serde_json::to_string(&out)?);
        return Ok(());
    }

    session_state::init_logger(cli.debug);
    let cfg = session_state::from_cli(cli)?;
    agent::run(cfg).await
}
