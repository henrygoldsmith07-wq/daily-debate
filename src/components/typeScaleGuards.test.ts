import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Proportion guard: the small-type scale must stay a ladder, not a drift.
// Every font-size below 1rem in the shared sheets has to sit on one of the
// agreed steps. Values above 1rem are display/headline sizes and are set
// per-surface on purpose.
//
// Deliberate exceptions (dense mobile compressions, kept small on purpose):
//   0.55 / 0.58 / 0.64rem — the argument-graph diagram and the practice
//   calendar's weekday letters inside media queries, where the container is
//   tighter than any label step allows.
const ALLOWED_SMALL_STEPS = new Set([
  "0.55",
  "0.58",
  "0.64",
  "0.65", // micro labels and chips
  "0.72", // labels
  "0.78", // small body
  "0.85", // panel headings, emphasised small text
  "0.9", // body
  "0.95", // quoted material (room)
  "0.98", // quoted material (guest, repair)
]);

function fontSizeValues(relative: string): string[] {
  const css = readFileSync(path.join(process.cwd(), relative), "utf8");
  const matches = css.matchAll(/font-size:\s*([0-9.]+)rem/g);
  return [...matches]
    .map((m) => m[1])
    .filter((v) => Number.parseFloat(v) < 1);
}

describe("type scale guards", () => {
  it("keeps every sub-1rem font size on the shared scale in globals.css", () => {
    const values = fontSizeValues("src/app/globals.css");
    const drifted = [...new Set(values.filter((v) => !ALLOWED_SMALL_STEPS.has(v)))];
    expect(drifted).toEqual([]);
  });

  it("keeps every sub-1rem font size on the shared scale in today.css", () => {
    const values = fontSizeValues("src/app/today.css");
    const drifted = [...new Set(values.filter((v) => !ALLOWED_SMALL_STEPS.has(v)))];
    expect(drifted).toEqual([]);
  });

  it("keeps every sub-1rem font size on the shared scale in design-pass.css", () => {
    const values = fontSizeValues("src/app/design-pass.css");
    const drifted = [...new Set(values.filter((v) => !ALLOWED_SMALL_STEPS.has(v)))];
    expect(drifted).toEqual([]);
  });
});
