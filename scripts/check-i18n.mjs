#!/usr/bin/env node
// i18n coverage check.
//
// The Arabic string is the dictionary key, which buys a lot: a missing entry
// degrades to correct Arabic instead of a raw identifier, and adding a string
// never needs a second file. The one failure mode it introduces is a *renamed*
// Arabic string — the component changes, the English table keeps the old key,
// and the translation silently disappears with nothing to catch it.
//
// This script closes that hole: every Arabic string literal in `src/` must have
// an entry in `src/lib/i18n.en.ts`. Exit code 1 on a missing entry, so CI can
// enforce it.
//
// Run: node scripts/check-i18n.mjs [--quiet]

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

// `new URL(..).pathname` percent-encodes the space in this repo's path, so use
// `fileURLToPath`, which does not.
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SRC = join(ROOT, "src");
const EN_FILE = join(SRC, "lib", "i18n.en.ts");
const QUIET = process.argv.includes("--quiet");

/** Arabic block, plus presentation forms and the tatweel. */
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name === "node_modules" || name === "dist") continue;
      out.push(...walk(path));
    } else if (/\.(tsx?|jsx?)$/.test(name)) {
      out.push(path);
    }
  }
  return out;
}

/**
 * Extract string literals from a source file.
 *
 * A regex cannot do this correctly: `\`a ${f("b")} c\`` nests a quoted literal
 * inside a template, and a greedy `["']…["']` scan then splices the two
 * together. This walks the text instead, tracking comments, and returns the
 * literal *content* of each `'…'`, `"…"`, and `` `…` ``, with `${…}` segments
 * replaced by `{x}` so a template's static skeleton can be looked up.
 */
function literals(source) {
  const out = [];
  let i = 0;
  const n = source.length;

  while (i < n) {
    const c = source[i];

    // Comments.
    if (c === "/" && source[i + 1] === "/") {
      while (i < n && source[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && source[i + 1] === "*") {
      i += 2;
      while (i < n && !(source[i] === "*" && source[i + 1] === "/")) i++;
      i += 2;
      continue;
    }

    if (c === '"' || c === "'" || c === "`") {
      const quote = c;
      let value = "";
      i++;
      while (i < n) {
        const ch = source[i];
        if (ch === "\\") {
          value += source[i] + source[i + 1];
          i += 2;
          continue;
        }
        if (ch === quote) {
          i++;
          break;
        }
        // `${ … }` inside a template: skip to the matching brace, emit `{x}`.
        if (quote === "`" && ch === "$" && source[i + 1] === "{") {
          i += 2;
          let depth = 1;
          while (i < n && depth > 0) {
            if (source[i] === "{") depth++;
            else if (source[i] === "}") depth--;
            if (depth > 0) i++;
          }
          i++;
          value += "{x}";
          continue;
        }
        value += ch;
        i++;
      }
      if (value && ARABIC.test(value)) out.push(value);
      continue;
    }

    i++;
  }
  return out;
}

/** Keys of the English table: the left-hand side of each `"…": "…"` entry. */
function enKeys() {
  const source = readFileSync(EN_FILE, "utf8");
  const keys = new Set();
  const re = /^\s*(["'])((?:\\.|(?!\1)[^\\])*)\1\s*:/gm;
  let match;
  while ((match = re.exec(source)) !== null) keys.add(match[2]);
  return keys;
}

/** Placeholder spelling and whitespace are not part of a key's identity. */
function normalise(value) {
  return value.replace(/\{[^}]*\}/g, "{}").replace(/\s+/g, " ").trim();
}

const keys = enKeys();
const used = new Map(); // normalised key -> { raw, file }
const missing = [];

for (const file of walk(SRC)) {
  if (file === EN_FILE) continue; // the table itself is the reference
  const rel = relative(ROOT, file).replace(/\\/g, "/");
  for (const raw of literals(readFileSync(file, "utf8"))) {
    const key = normalise(raw);
    if (!used.has(key)) used.set(key, { raw, file: rel });
  }
}

for (const [key, { raw, file }] of used) {
  const known = [...keys].some((k) => normalise(k) === key);
  if (!known) missing.push(`missing: ${JSON.stringify(raw)}  (${file})`);
}

const unused = [...keys].filter((k) => !used.has(normalise(k)));

if (!QUIET) {
  console.log(`i18n: ${used.size} Arabic strings in src/, ${keys.size} English entries.`);
}

// Unused entries are reported but do not fail. Some Arabic copy is legitimately
// unreachable from `src/` (it lives in `index.html`, or the host sends it and
// this table only anticipates the wording), and failing on that would train the
// maintainer to ignore the script. A *missing* entry is the real defect.
for (const key of unused) {
  if (!QUIET) console.warn(`i18n: unused: ${JSON.stringify(key)}`);
}

if (missing.length === 0) {
  if (!QUIET) console.log("i18n: ok");
  process.exit(0);
}
console.error(`i18n: ${missing.length} missing translation(s)`);
for (const line of missing.slice(0, 200)) console.error("  " + line);
if (missing.length > 200) console.error(`  … and ${missing.length - 200} more`);
process.exit(1);
