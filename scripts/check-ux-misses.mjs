#!/usr/bin/env node
// UX miss guard — the recurring miss classes this repo has shipped before, as
// one script. Read the failure and fix the cause; only extend the allowlists
// with a reason in the PR body.
//
//  1. Type scale    every sub-1rem font-size in the shared sheets sits on the
//                   agreed ladder (typeScaleGuards.test.ts keeps the same list).
//  2. Orphan token  a custom property defined in globals.css that no file reads
//                   (shipped before: --shadow-plate after a trim).
//  3. Orphan class  a class defined in globals.css that no source or test names
//                   (shipped before: .home-motion-number / .home-motion-anchor).
//  4. Orphan comp.  a src/components/*.tsx no other file imports (the "renders
//                   but is never mounted" miss class).
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const skipDirs = new Set(["node_modules", ".next", ".git", "out", "build", "coverage"]);

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (skipDirs.has(name)) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const files = [...walk(path.join(root, "src")), ...walk(path.join(root, "tests"))].filter((f) =>
  /\.(tsx?|css|mjs|js)$/.test(f),
);
const texts = new Map(files.map((f) => [f, readFileSync(f, "utf8")]));
const cssOf = (rel) => (existsSync(path.join(root, rel)) ? readFileSync(path.join(root, rel), "utf8") : "");
const problems = [];

const ALLOWED_SMALL = new Set(["0.55", "0.58", "0.64", "0.65", "0.72", "0.78", "0.85", "0.9", "0.95", "0.98"]);
for (const rel of ["src/app/globals.css", "src/app/today.css"]) {
  const css = cssOf(rel);
  for (const m of css.matchAll(/font-size:\s*([0-9.]+)rem/g)) {
    if (Number.parseFloat(m[1]) < 1 && !ALLOWED_SMALL.has(m[1])) {
      problems.push(`type scale: ${rel} uses font-size ${m[1]}rem (off the ladder)`);
    }
  }
}

const globals = cssOf("src/app/globals.css");

// Tailwind v4 theme namespaces (--color-*, --font-*, ...) become utilities, so
// they are consumed by class names rather than by var(); skip those namespaces.
const THEME_NAMESPACE = /^--(color|font|text|spacing|breakpoint|container|leading|tracking|ease|animate)-/;
const tokens = new Set(
  [...globals.matchAll(/(?:^|[;{\s])(--[a-z0-9-]+)\s*:/gm)]
    .map((m) => m[1])
    .filter((name) => !THEME_NAMESPACE.test(name)),
);
const usageText = [...texts.values()].join("\n");
for (const token of tokens) {
  const re = new RegExp("var\\(\\s*" + token.replace(/-/g, "\\-") + "(?![a-z0-9-])");
  if (!re.test(usageText)) problems.push(`orphan token: ${token} is defined in globals.css but no rule reads it`);
}

const classes = new Set([...globals.matchAll(/\.([a-zA-Z][a-z0-9-]+)/g)].map((m) => m[1]));
const sourceText = [...texts.entries()].filter(([f]) => !f.endsWith(".css")).map(([, t]) => t).join("\n");
// A class assembled in a template string (pid-mark-${tone}) is used even though
// its full name never appears in the source.
const builtDynamically = (cls) => {
  for (let i = 4; i < cls.length - 1; i += 1) {
    const prefix = cls.slice(0, i);
    if (!prefix.includes("-")) continue;
    if (sourceText.includes(prefix + "-${")) return true;
  }
  return false;
};
for (const cls of classes) {
  const re = new RegExp("(?<![a-z0-9-])" + cls + "(?![a-z0-9-])");
  if (!re.test(sourceText) && !builtDynamically(cls)) {
    problems.push(`orphan class: .${cls} is defined in globals.css but no component or test names it`);
  }
}

// 4. Orphan component — a src/components/*.tsx that no other file imports
//    (the "screens that render but are never mounted" miss class).
const componentFiles = files.filter(
  (f) => f.startsWith(path.join(root, "src/components/")) && f.endsWith(".tsx") && !f.endsWith(".test.tsx"),
);
for (const file of componentFiles) {
  const base = path.basename(file, ".tsx");
  const re = new RegExp(`[/"']${base}["']`);
  const used = [...texts.entries()].some(([f, t]) => f !== file && re.test(t));
  if (!used) problems.push(`orphan component: ${path.relative(root, file)} is never imported`);
}

if (problems.length) {
  console.error(`UX miss guard: ${problems.length} problem(s)\n`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log("UX miss guard: clean (type scale, orphan tokens, orphan classes, orphan components)");
