import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import DraftCheckPanel from "./DraftCheckPanel";
import { DRAFT_CHECK_NOTE } from "@/lib/draftCheck";

const OPPONENT =
  "School phones should stay allowed because students need them for emergencies during the school day.";

const FULL_DRAFT =
  "Their claim that phones are needed for emergencies assumes no other way to reach a parent. " +
  "This house would ban phones because lesson use fragments attention, which means less learning happens. " +
  "According to OECD data, distraction is linked to lower scores. " +
  "On balance, the learning gain matters more than convenience, because schools can keep a locked emergency phone.";

describe("DraftCheckPanel", () => {
  it("is a collapsed native disclosure with the honesty note inside", () => {
    const html = renderToStaticMarkup(
      <DraftCheckPanel text={FULL_DRAFT} opponentText={OPPONENT} />,
    ).replace(/&#x27;/g, "'");
    expect(html).toContain("<details");
    expect(html).toContain('data-testid="draft-check"');
    expect(html).toContain("Check my draft before sending");
    expect(html).toContain(DRAFT_CHECK_NOTE);
    expect(html).not.toContain("out of 100");
  });

  it("lists all five parts with worded seen/not-seen status for a full draft", () => {
    const html = renderToStaticMarkup(
      <DraftCheckPanel text={FULL_DRAFT} opponentText={OPPONENT} />,
    );
    expect(html.match(/data-draft-item=/g)).toHaveLength(5);
    expect(html).toContain('data-draft-item="opponent" data-observed="yes"');
    expect(html).toContain('data-draft-item="evidence" data-observed="yes"');
    expect(html).toContain("Seen in your draft:");
  });

  it("marks missing parts and shows what to add on a thin draft", () => {
    const html = renderToStaticMarkup(
      <DraftCheckPanel text="Phones are bad." opponentText={OPPONENT} />,
    );
    expect(html).toContain('data-draft-item="claim" data-observed="no"');
    expect(html).toContain('data-testid="draft-check-too-short"');
    expect(html).toContain("State one clear position in the first sentence.");
  });

  it("never renders the row for the skill under silent test", () => {
    const html = renderToStaticMarkup(
      <DraftCheckPanel text={FULL_DRAFT} opponentText={OPPONENT} suppressKind="evidence" />,
    );
    expect(html).not.toContain('data-draft-item="evidence"');
    expect(html).not.toContain("Name a real source, study, report or dataset");
    expect(html.match(/data-draft-item=/g)).toHaveLength(4);
  });
});
