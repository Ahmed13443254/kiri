#!/usr/bin/env node
// Local-only architectural invariant guard for CI.
//
// Kiri's Tauri host (`src-tauri/`) and frontend (`src/`) must NEVER embed an
// HTTP server, WebSocket server, or raw network listener — all host <-> GUI
// communication goes strictly over Tauri IPC, and only `engine/` speaks HTTP
// to configured model/MCP endpoints.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const violations = [];

// 1. Check src-tauri/Cargo.toml for forbidden HTTP/WS server or client crates.
const tauriCargoPath = join(ROOT, "src-tauri", "Cargo.toml");
const tauriCargo = readFileSync(tauriCargoPath, "utf8");
const forbiddenCrates = [
  "axum",
  "actix-web",
  "warp",
  "rocket",
  "hyper",
  "reqwest",
  "tungstenite",
  "tokio-tungstenite",
  "tiny_http",
];

for (const crateName of forbiddenCrates) {
  const re = new RegExp(`^\\s*${crateName}\\s*=`, "m");
  if (re.test(tauriCargo)) {
    violations.push(`src-tauri/Cargo.toml: forbidden network crate "${crateName}"`);
  }
}

function walk(dir, exts) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (["node_modules", "dist", "target", "gen"].includes(name)) continue;
      out.push(...walk(p, exts));
    } else if (exts.test(name)) {
      out.push(p);
    }
  }
  return out;
}

// 2. Scan src-tauri/src/ for network listeners outside #[cfg(test)].
const rustPatterns = [
  /TcpListener::bind\s*\(/,
  /UdpSocket::bind\s*\(/,
  /HttpServer::new\s*\(/,
];

for (const file of walk(join(ROOT, "src-tauri", "src"), /\.rs$/)) {
  const raw = readFileSync(file, "utf8");
  const prodOnly = raw.split("#[cfg(test)]")[0];
  const rel = relative(ROOT, file).replace(/\\/g, "/");
  for (const re of rustPatterns) {
    if (re.test(prodOnly)) {
      violations.push(`${rel}: forbidden network listener (${re.source})`);
    }
  }
}

// 3. Scan src/ for browser WebSocket or Node HTTP servers.
const tsPatterns = [
  /\bnew\s+WebSocket\s*\(/,
  /\bhttp\.createServer\s*\(/,
  /\bhttps\.createServer\s*\(/,
];

for (const file of walk(join(ROOT, "src"), /\.(tsx?|jsx?)$/)) {
  const raw = readFileSync(file, "utf8");
  const rel = relative(ROOT, file).replace(/\\/g, "/");
  for (const re of tsPatterns) {
    if (re.test(raw)) {
      violations.push(`${rel}: forbidden network socket/server (${re.source})`);
    }
  }
}

if (violations.length > 0) {
  console.error("local-only guard FAILED:");
  for (const v of violations) console.error("  - " + v);
  process.exit(1);
}

console.log("local-only guard: ok (zero HTTP/WS listeners or forbidden crates in host/frontend)");
