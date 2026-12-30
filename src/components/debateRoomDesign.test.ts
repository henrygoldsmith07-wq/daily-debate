import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function source(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

// The live debate room carries the product's signature: the learner's own
// words. These guards stop the transcript from drifting back to uniform chat
// bubbles (the learner's text was once a near-invisible 10% overlay) and keep
// the room's system chrome quieter than the speeches.

describe("debate room design guards", () => {
  const panel = source("src/components/debate/DebateLivePanel.tsx");
  const css = source("src/app/globals.css");

  it("sets the transcript in the house serif as quoted material", () => {
    for (const cls of ["room-quote", "room-quote-ai", "room-quote-learner"]) {
      expect(css).toContain(`.${cls}`);
    }
    const quote = css.slice(css.indexOf(".room-quote {"), css.indexOf(".room-note {"));
    expect(quote).toContain("Georgia");
    // Both sides' exact wording uses the artifact classes, not bare bubbles.
    expect(panel).toContain("room-quote room-quote-ai max-w-[85%]");
    expect(panel).toContain('className="room-quote room-quote-learner"');
    // The learner's words sit on a plainly visible surface, not a 10% overlay.
    expect(panel).not.toContain("bg-surface/10");
  });

  it("keeps the streaming reply in the same quotation style as saved turns", () => {
    const streaming = source("src/components/debate/StreamingOpponentReply.tsx");
    expect(streaming).toContain("room-quote room-quote-ai room-quote-ai-latest");
    expect(streaming).not.toContain("bg-[var(--accent-soft)]");
  });

  it("emphasises the opponent's latest move, which is the one to answer", () => {
    expect(css).toContain(".room-quote-ai-latest {");
    expect(panel).toContain("latestAiIndex");
    expect(panel).toContain('room-quote-ai-latest" : ""}');
  });

  it("names the speaker for screen readers without visual chrome", () => {
    expect(panel).toContain('<span className="sr-only">Opponent: </span>');
    expect(panel).toContain('<span className="sr-only">You: </span>');
  });

  it("steps the topic heading above the body text", () => {
    // Design pass v2 (29 Dec 2026): the room title uses the display class so
    // the motion is the screen's heading, not a small chat header.
    expect(panel).toContain('<h1 className="room-title">{topic.title}</h1>');
    expect(panel).not.toContain('<h1 className="text-sm font-medium text-ink2">');
  });

  it("keeps the room's setup notes quiet, without their old boxes", () => {
    expect(css).toContain(".room-note {");
    expect(panel).toContain('className="room-note" data-testid="challenge-reason"');
    const ladder = source("src/components/debate/LadderLevelNote.tsx");
    expect(ladder).toContain('className="room-note"');
    for (const s of [panel, ladder]) {
      expect(s).not.toContain('border border-[var(--rule)] bg-surface-2 px-3 py-2');
    }
  });

  it("marks the finish-unlock point with a gap, not a stray pipe", () => {
    const progress = source("src/components/RoundProgress.tsx");
    expect(progress).not.toContain("h-3 w-px");
    expect(progress).toContain("Finishing unlocks after round");
  });
});

describe("pvp room design guards", () => {
  const pvp = source("src/components/PvpRoom.tsx");

  it("gives both players' words the artifact treatment, not chat bubbles", () => {
    expect(pvp).toContain('"room-quote room-quote-learner"');
    expect(pvp).toContain("room-quote room-quote-ai");
    // The learner's words sit on a plainly visible surface, not a 10% overlay.
    expect(pvp).not.toContain("bg-surface/10");
    expect(pvp).not.toContain("rounded-2xl");
  });

  it("emphasises the opponent's latest move, which is the one to answer", () => {
    expect(pvp).toContain("room-quote-ai-latest");
    expect(pvp).toContain("latestOpponentIndex");
  });

  it("steps the topic heading above the body text", () => {
    expect(pvp).toContain('<h1 className="text-lg font-semibold tracking-tight text-ink">');
    expect(pvp).not.toContain('<h1 className="text-xs uppercase tracking-wide text-ink3">');
  });

  it("quotes each side's closing line on the result screen", () => {
    expect(pvp).toContain('data-testid="pvp-closing-lines"');
    expect(pvp).toContain('data-testid="pvp-my-closing-line"');
    expect(pvp).toContain('data-testid="pvp-opponent-closing-line"');
    expect(pvp).toContain("Your closing line");
    expect(pvp).toContain("room-quote room-quote-learner mt-1");
    expect(pvp).toContain("room-quote room-quote-ai mt-1");
  });

  it("announces the same round progress the bar paints", () => {
    // The painted width counts completed rounds (current - 1); the
    // progressbar value must say the same number, not the round in play.
    expect(pvp).toContain("aria-valuenow={Math.max(0, Math.min(match.current_round - 1, match.round_limit))}");
  });
});
