#!/usr/bin/env node
// Scripted check for the recurring miss classes this repo has shipped before.
// Run it before opening a PR:  node scripts/check-miss-classes.mjs
// Exit code 1 means at least one miss class is present.

import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const failures = [];
const fail = (cls, where, msg) => failures.push("[" + cls + "] " + where + ": " + msg);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next" || name === ".git") continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const files = walk(path.join(root, "src"));
const cssFiles = files.filter((f) => f.endsWith(".css"));
const codeFiles = files.filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f));
const rel = (f) => path.relative(root, f).replace(/\\/g, "/");

// 1. Coloured left bars (unslop rule 1). A neutral hairline is fine.
for (const f of cssFiles) {
  const text = readFileSync(f, "utf8");
  for (const m of text.matchAll(/border-left:\s*([^;]+);/g)) {
    const value = m[1].trim();
    if (/^(none|0)\b/.test(value)) continue;
    if (/\bvar\(--line\)|\bvar\(--board-line\)|transparent|rgba\(0,\s*0,\s*0/.test(value)) continue;
    fail("left-bar", rel(f), "coloured border-left: " + value);
  }
}

// 2. A user's day written from the UTC clock (the PvP streak bug).
for (const f of codeFiles) {
  if (!rel(f).startsWith("src/app/api/")) continue;
  const text = readFileSync(f, "utf8");
  const writesActivityDay = text.includes("last_activity_date");
  if (writesActivityDay && text.includes("toISOString().slice(0, 10)")) {
    fail("utc-day", rel(f), "writes the activity day from the UTC clock; use dateKeyInTimeZone(profile.timezone)");
  }
}

// 3. A fixed light palette with no dark counterpart (the schools-board bug).
function luminance(hex) {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
const declarations = new Map();
for (const f of cssFiles) {
  const text = readFileSync(f, "utf8");
  for (const m of text.matchAll(/(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{3,6})\s*;/g)) {
    const key = m[1];
    if (!declarations.has(key)) declarations.set(key, []);
    declarations.get(key).push(luminance(m[2]));
  }
}
for (const [key, values] of declarations) {
  if (key === "--board-marker") continue;
  const light = values.filter((v) => v > 0.6).length;
  const dark = values.filter((v) => v < 0.3).length;
  if (light > 0 && dark === 0 && !key.startsWith("--ink")) {
    fail("light-palette", "css tokens", key + " only ever has light values (" + light + "), no dark counterpart");
  }
}

// 4. A component that is rendered nowhere (built but never mounted).
const allSource = codeFiles.map((f) => readFileSync(f, "utf8")).join("\n");
for (const f of codeFiles) {
  const r = rel(f);
  if (!r.startsWith("src/components/") || !r.endsWith(".tsx")) continue;
  if (r.includes("/debate/")) continue;
  const base = path.basename(f, ".tsx");
  const name = base.includes(".") ? base.split(".")[0] : base;
  const imported = new RegExp("from\\s+[\"'][^\"']*" + name + "[\"']").test(allSource);
  if (!imported) fail("unmounted", r, "no file imports this component");
}

// 5. Contrast token pairings below AA (the palette bug that ships silently).
function hexLum(hex) {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const rgb = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
}
function ratio(a, b) {
  const hi = Math.max(hexLum(a), hexLum(b));
  const lo = Math.min(hexLum(a), hexLum(b));
  return (hi + 0.05) / (lo + 0.05);
}
function blocks(css) {
  const out = [];
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) out.push({ selector: m[1].trim(), body: m[2] });
  return out;
}
function tokens(parts) {
  const map = {};
  for (const part of parts) {
    for (const m of part.body.matchAll(/(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{3,6})\s*;/g)) map[m[1]] = m[2];
  }
  return map;
}
const lightTokens = {};
const darkTokens = {};
for (const f of cssFiles) {
  const parsed = blocks(readFileSync(f, "utf8"));
  Object.assign(lightTokens, tokens(parsed.filter((b) => b.selector.includes(":root") && !b.selector.includes(".dark"))));
  Object.assign(darkTokens, tokens(parsed.filter((b) => b.selector.includes(".dark"))));
}
const contrastPairs = [["--bg", "--ink", 4.5], ["--bg", "--ink-2", 4.5], ["--bg", "--ink-3", 3], ["--surface", "--ink", 4.5], ["--surface", "--ink-2", 4.5], ["--surface-2", "--ink", 4.5], ["--surface-2", "--ink-2", 4.5]];
for (const [theme, map] of [["light", lightTokens], ["dark", darkTokens]]) {
  for (const [bg, fg, min] of contrastPairs) {
    if (!map[bg] || !map[fg]) continue;
    const r = ratio(map[bg], map[fg]);
    if (r < min) fail("contrast", theme, bg + " / " + fg + " = " + r.toFixed(2) + ":1, below " + min + ":1");
  }
}
if (failures.length) {
  console.error("check-miss-classes: " + failures.length + " miss class(es) present\n");
  for (const f of failures) console.error("  " + f);
  process.exit(1);
}
console.log("check-miss-classes: clean (" + codeFiles.length + " source files, " + cssFiles.length + " stylesheets)");
