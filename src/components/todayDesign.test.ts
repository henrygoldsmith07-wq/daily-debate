import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function source(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

// Signed-in Today cannot be rendered in this repo's test harness without a
// database, so these guards read the two files that shape it. They stop the
// margin repair from silently losing its styles again (the classes were in
// the markup with no CSS at all), and stop the practice ledger from drifting
// back into a wall of three identical cards.

describe("signed-in Today design guards", () => {
  const css = source("src/app/globals.css");
  const page = source("src/app/page.tsx");
  const topic = source("src/components/TopicCard.tsx");

  it("styles the margin repair that TopicCard renders", () => {
    for (const cls of ["home-margin-note", "home-margin-cue", "home-margin-glyph", "home-margin-line"]) {
      expect(topic).toContain(cls);
      expect(css).toContain(`.${cls}`);
    }
    // Serif only for the sentence being worked on; blue only for its cue.
    const line = css.slice(css.indexOf(".home-margin-line"), css.indexOf(".today-motion-line"));
    expect(line).toContain("Georgia");
    const cue = css.slice(css.indexOf(".home-margin-glyph"), css.indexOf(".home-margin-line"));
    expect(cue).toContain("var(--speak)");
  });

  it("shows a carried-over guest repair as the artifact, not a described paragraph", () => {
    expect(page).toContain('<div className="home-carryover-repair"');
    expect(page).toContain("<blockquote>{guestCarryover.repairText}</blockquote>");
    expect(page).not.toContain('<blockquote className="mt-2 border-l-2 border-[var(--rule)]');
    const repair = css.slice(css.indexOf(".home-carryover-repair"), css.indexOf(".home-carryover-tag"));
    expect(repair).toContain("Georgia");
    expect(repair).toContain("var(--speak)");
  });

  it("uses a hairline ledger for the practice block, not three equal cards", () => {
    expect(page).toContain('<div className="home-ledger">');
    expect(page).toContain('<article className="home-ledger-plate">');
    expect(page).toContain('<article className="home-ledger-row">');
    expect(page).not.toContain('<div className="home-secondary-grid">');
    expect(page).not.toContain('<article className="home-secondary-card">');
    expect(css).toContain(".home-ledger-row {");
    expect(css).toContain("border-bottom: 1px solid var(--line);");
  });

  it("keeps the bright action on the motion, not on the lower nudge", () => {
    expect(page).toContain('className="home-ledger-action inline-flex min-h-11 items-center self-start"');
    expect(page).not.toContain('className="btn btn-primary shrink-0 self-start px-4 py-2 text-center text-sm" data-testid="weakness-nudge-drill"');
  });

  it("does not stack an eyebrow above the training target heading", () => {
    const target = page.slice(page.indexOf('id="today-target-heading"') - 200, page.indexOf('id="today-target-heading"') + 120);
    expect(target).toContain("Today&apos;s target:");
    expect(target).not.toContain("uppercase");
  });

  it("measures long motion titles so they wrap as one line", () => {
    expect(css).toContain(".today-motion-line { text-wrap: balance; }");
  });
});
