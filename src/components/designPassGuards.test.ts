import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Recurring miss classes from the 29-31 Dec design pass, checked statically so
// they cannot ship again.

const sheetPath = "src/app/design-pass.css";

function sheet(): string {
  return readFileSync(path.join(process.cwd(), sheetPath), "utf8");
}

describe("design pass guards", () => {
  it("every infinite animation has a prefers-reduced-motion escape", () => {
    const css = sheet();
    const reducedAt = css.lastIndexOf("@media (prefers-reduced-motion");
    expect(reducedAt).toBeGreaterThan(-1);
    const reduced = css.slice(reducedAt);
    const offenders: string[] = [];
    for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = match[1].trim();
      const body = match[2];
      if (!/animation:[^;]*\binfinite\b/.test(body)) continue;
      const leaf = selector.split(/[\s,]+/).pop()?.replace(/:hover$/, "") ?? selector;
      if (!reduced.includes(leaf)) offenders.push(selector);
    }
    expect(offenders).toEqual([]);
  });

  it("the paper verdict re-scopes every legacy alias it inherits", () => {
    const css = sheet();
    const start = css.lastIndexOf(".verdict-card {");
    expect(start).toBeGreaterThan(-1);
    const scope = css.slice(start, css.indexOf("}", start));
    for (const alias of ["--ink:", "--ink-3:", "--surface:", "--speak:", "--accent-soft:", "--rule:", "--foreground:"]) {
      expect(scope, `the paper verdict must re-declare ${alias}`).toContain(alias);
    }
  });
});

