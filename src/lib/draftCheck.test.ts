import { describe, expect, it } from "vitest";
import { DRAFT_CHECK_NOTE, draftCheckFor } from "./draftCheck";

// The opponent's latest speech the draft is checked against.
const OPPONENT =
  "School phones should stay allowed because students need them for emergencies, and a total ban would punish responsible students for the behaviour of a few.";

const FULL_DRAFT =
  "Their claim that a total ban punishes responsible students assumes schools cannot make exceptions. " +
  "This house would ban phones because lesson phone use fragments attention, which means less learning happens. " +
  "According to OECD data, phone distraction is linked to lower scores. " +
  "On balance, the learning gain matters more than the emergency inconvenience, because classrooms can keep one locked emergency phone.";

function item(report: ReturnType<typeof draftCheckFor>, key: string) {
  return report.items.find((i) => i.key === key);
}

describe("draftCheckFor", () => {
  it("sees every part in a draft that makes all five moves", () => {
    const report = draftCheckFor(FULL_DRAFT, OPPONENT);
    expect(report.items.map((i) => i.key)).toEqual([
      "claim",
      "reasoning",
      "opponent",
      "impact",
      "evidence",
    ]);
    expect(report.items.every((i) => i.observed)).toBe(true);
    expect(report.suppressedCount).toBe(0);
    expect(report.tooShort).toBe(false);
  });

  it("flags each missing part with what to add, on a thin draft", () => {
    const report = draftCheckFor("Phones are bad.", OPPONENT);
    expect(report.tooShort).toBe(true);
    for (const i of report.items) {
      expect(i.observed).toBe(false);
      expect(i.hint.length).toBeGreaterThan(10);
    }
  });

  it("does not credit a bare contrast word as answering the opponent", () => {
    // The false positive the shared engagement definition exists to stop:
    // "however" plus no shared content with the opposing point.
    const report = draftCheckFor(
      "However, my policy is simply better and everyone should support it because it is obviously right for schools.",
      OPPONENT,
    );
    expect(item(report, "opponent")?.observed).toBe(false);
  });

  it("keeps the honesty note formative: no score, paraphrases can be missed", () => {
    expect(DRAFT_CHECK_NOTE).toContain("not a score");
    expect(DRAFT_CHECK_NOTE).toContain("paraphrase can be missed");
    expect(DRAFT_CHECK_NOTE).toContain("Sending is always your choice");
  });

  it("suppresses the evidence row when evidence is the skill under test", () => {
    const report = draftCheckFor(FULL_DRAFT, OPPONENT, { suppressKind: "evidence" });
    expect(item(report, "evidence")).toBeUndefined();
    expect(report.suppressedCount).toBe(1);
    expect(report.items).toHaveLength(4);
    // Nothing left behind names the suppressed skill's instruction.
    expect(report.items.map((i) => i.hint).join(" ")).not.toContain("source, study");
  });

  it("suppresses the opponent row for rebuttal and for clarity retests", () => {
    for (const kind of ["rebuttal", "clarity"]) {
      const report = draftCheckFor(FULL_DRAFT, OPPONENT, { suppressKind: kind });
      expect(item(report, "opponent"), kind).toBeUndefined();
      expect(report.suppressedCount, kind).toBe(1);
    }
  });

  it("suppresses reasoning for logic and trade-off for impact retests", () => {
    expect(item(draftCheckFor(FULL_DRAFT, OPPONENT, { suppressKind: "logic" }), "reasoning")).toBeUndefined();
    expect(item(draftCheckFor(FULL_DRAFT, OPPONENT, { suppressKind: "impact" }), "impact")).toBeUndefined();
  });

  it("suppresses nothing for structure, unknown or absent retest kinds", () => {
    for (const kind of ["structure", "steelmanning", "nonsense", null, undefined]) {
      const report = draftCheckFor(FULL_DRAFT, OPPONENT, { suppressKind: kind });
      expect(report.items, String(kind)).toHaveLength(5);
      expect(report.suppressedCount, String(kind)).toBe(0);
    }
  });

  it("handles an empty opponent text (first speech shape) without crediting engagement", () => {
    const report = draftCheckFor(FULL_DRAFT, "");
    expect(item(report, "opponent")?.observed).toBe(false);
    expect(item(report, "claim")?.observed).toBe(true);
  });
});
