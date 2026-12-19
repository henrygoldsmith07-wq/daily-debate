import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// "Fix this now" routes the learner to the repair exercise and focuses its
// textarea. The panel keeps that textarea disabled while it loads the attempt
// history, and a single focus() call on a disabled field is silently dropped
// (observed in e2e: the learner landed with the field unfocused). These
// guards pin the bounded retry that keeps the focus request alive until the
// field accepts it.

function source(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

describe("repair focus routing", () => {
  const s = source("src/components/debate/DebateResultCard.tsx");

  it("scrollToRepair retries focus until the textarea is enabled", () => {
    expect(s).toMatch(/const focusWhenReady = \(\) => \{[\s\S]*?querySelector<HTMLTextAreaElement>\("textarea"\)[\s\S]*?!textarea\.disabled[\s\S]*?textarea\.focus\(\{ preventScroll: true \}\);/);
  });

  it("the retry is bounded so a stuck panel cannot loop forever", () => {
    expect(s).toMatch(/Date\.now\(\) - startedAt < [0-9_]{4,}/);
  });

  it("focus still avoids fighting the smooth scroll", () => {
    expect(s).toContain("preventScroll: true");
    expect(s).toContain('scrollIntoView({ behavior: "smooth", block: "start" })');
  });
});
