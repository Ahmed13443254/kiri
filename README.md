# kiri

An Arabic-first (RTL) and English (LTR) agentic coding desktop application built with React, TypeScript, Rust, and Tauri.

## Features

- **Workspace & Sessions:** Persistent left-sidebar workspace with date-grouped sessions (`Today` / `Yesterday` / `Older`), inline renaming, full-text transcript search (SQLite FTS5), session forking, resume picker, and Markdown export.
- **Multi-Provider AI Engine:** Native support for Anthropic, OpenAI-compatible APIs, and local gateways (Ollama / LM Studio) with OS keychain storage for API keys and automatic `/models` probing.
- **Agentic Tools & Extensions:** File read/write/edit (`MultiEdit` atomic batch edits), shell execution with read-only sandbox rules, Grep/Glob, subagent delegation, `.kiri/` Skills, Agents, Hooks, MCP servers, and lightweight Custom Tools (`custom__*`).
- **Developer Experience:** Command Palette (`Ctrl+K`), global keyboard shortcuts (`Ctrl+N`, `Ctrl+B`, `Ctrl+Shift+D`), `/` slash commands, `@` mentions, drag-and-drop & clipboard image attachments, queued prompts while streaming, rich Markdown rendering, grouped tool steps, Diff Review, Permission Rules, and OS notifications.
- **Themes & Localization:** Full Arabic RTL and English LTR interface with Ultra-Dark, Crisp Light, and custom color theming.

## Repository structure

| Directory | Purpose |
| --- | --- |
| `src/` | React, TypeScript, and CSS desktop interface |
| `engine/` | Rust agent engine communicating over NDJSON stdin/stdout |
| `src-tauri/` | Tauri v2 desktop host, SQLite storage, and OS credential vault |
| `scripts/` | Build and i18n coverage verification scripts |
| `tests/` | Engine and storage integration probes |

## Requirements

- Node.js (see `.nvmrc`) and npm
- Rust and Cargo
- A C compiler (for bundled SQLite compilation) and platform Tauri prerequisites

## Development

```bash
npm install
npm run dev
```

For the full desktop application with engine and SQLite host:

```bash
cargo build --manifest-path engine/Cargo.toml --release
npm run tauri dev
```

## Build

```bash
cargo build --manifest-path engine/Cargo.toml --release
npm run build
npm run tauri build
```

> On Windows, if your repository path contains spaces, set `CARGO_TARGET_DIR` to a space-free path (for example `C:\Users\<USER>\.kiri-target`) when building `src-tauri` with MinGW.

## Verification

```bash
npm run verify
```

`npm run verify` checks TypeScript types (`tsc --noEmit`), i18n coverage (`scripts/check-i18n.mjs`), engine unit tests (`cargo test --manifest-path engine/Cargo.toml`), and Tauri host tests (`cargo test --manifest-path src-tauri/Cargo.toml --lib`).

## Security

- API keys are stored in the OS credential vault (Windows Credential Manager, macOS Keychain, or Linux Secret Service) and passed to the engine subprocess via environment variables rather than command-line arguments.
- Database queries are strictly parameterized and local session data never leaves your machine except to your configured AI provider endpoint.

## License

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](https://github.com/the-shop/mitnc/blob/main/LICENSE)

Licensed under the MIT + NO CLAUDE License (`MITNC-1.0`, SPDX: `LicenseRef-MITNC-1.0`). See [LICENSE](LICENSE).
