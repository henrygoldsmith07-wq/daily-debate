import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function source(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

// Henry's UI unslop rules (docs/design-rules.md). These guards keep the
// public screens from drifting back into the patterns the rules ban: coloured
// left borders, pills on every row, and cards that only open from a small
// control in the corner.

describe("unslop UI guards", () => {
  const globals = source("src/app/globals.css");
  const today = source("src/app/today.css");

  it("keeps every left border neutral", () => {
    const declarations = globals.match(/border-left(?:-color)?\s*:[^;]+;/g) ?? [];
    expect(declarations.length).toBeGreaterThan(0);
    for (const declaration of declarations) {
      expect(declaration).toContain("var(--line)");
    }
    for (const declaration of today.match(/border-left(?:-color)?\s*:[^;]+;/g) ?? []) {
      expect(declaration).toContain("var(--line)");
    }
  });

  it("labels the Explore sides as plain text, not pills", () => {
    const start = today.indexOf(".explore-side-chip {");
    const rule = today.slice(start, today.indexOf("}", start) + 1);
    expect(rule).not.toContain("border-radius");
    expect(rule).not.toContain("background");
  });

  it("makes the whole Explore card the link and keeps the vote controls above it", () => {
    const stretchedStart = today.indexOf(".explore-card-title a::after");
    const stretched = today.slice(stretchedStart, today.indexOf("}", stretchedStart) + 1);
    expect(stretched).toContain("position: absolute");
    expect(stretched).toContain("inset: 0");
    const voteStart = today.indexOf(".explore-vote {");
    const vote = today.slice(voteStart, today.indexOf("}", voteStart) + 1);
    expect(vote).toContain("z-index: 1");
    expect(source("src/components/ExploreCard.tsx")).not.toContain("explore-card-expand");
  });
});
