import { describe, expect, it } from "vitest";
import type { ArgGraph, ArgNode } from "./argGraph";
import {
  dailyNumber,
  guestRoundMark,
  MAX_SHARE_ROUNDS,
  parseShareQuery,
  shareImageCopy,
  shareQuery,
  shareText,
  soloRoundMarks,
  squares,
  type ShareCardInput,
} from "./shareCard";

function graphOf(nodes: ArgNode[]): ArgGraph {
  return {
    nodes,
    edges: [],
    dropped: [],
    contradictions: [],
    concessions: [],
    fallacies: [],
    evidenceStats: { total: 0, byOwner: { a: 0, b: 0, ai: 0 }, byStrength: { cited: 0, strong: 0, general: 0, anecdotal: 0 }, unsupportedClaimIds: [] },
    impactComparison: null,
  };
}

const node = (id: string, kind: ArgNode["kind"], owner: "a" | "ai", round: number, targets?: string[]): ArgNode => ({
  id,
  kind,
  owner,
  round,
  text: "t",
  ...(targets ? { targets } : {}),
});

describe("dailyNumber", () => {
  it("counts days from the epoch, starting at 1", () => {
    expect(dailyNumber("2026-08-21")).toBe(1);
    expect(dailyNumber("2026-08-22")).toBe(2);
    expect(dailyNumber("2026-10-30T23:59:00Z")).toBe(71);
    expect(dailyNumber("2020-01-01")).toBe(1);
    expect(dailyNumber("junk")).toBe(1);
    // 2026-02-30 would roll to 2026-03-02 and read as day #194 instead of the fallback.
    expect(dailyNumber("2026-02-30")).toBe(1);
    expect(dailyNumber("2026-13-01")).toBe(1);
  });

  it("accepts a Date (an RSC prop) and a missing value", () => {
    expect(dailyNumber(new Date("2026-08-21T00:00:00Z"))).toBe(1);
    expect(dailyNumber(new Date("2026-10-30T23:59:00Z"))).toBe(71);
    expect(dailyNumber(undefined)).toBe(1);
    expect(dailyNumber(null)).toBe(1);
  });
});

describe("soloRoundMarks", () => {
  it("marks each opponent round answered or dropped, in round order", () => {
    const graph = graphOf([
      node("o1", "claim", "ai", 1),
      node("u1", "rebuttal", "a", 2, ["o1"]),
      node("o2", "claim", "ai", 2),
      node("u2", "claim", "a", 3),
      node("o3", "claim", "ai", 3),
      node("u3", "rebuttal", "a", 4, ["o3"]),
    ]);
    expect(soloRoundMarks(graph)).toEqual(["answered", "dropped", "answered"]);
  });

  it("invents nothing when there is no graph or no opportunity", () => {
    expect(soloRoundMarks(null)).toEqual([]);
    expect(soloRoundMarks(graphOf([node("u1", "claim", "a", 1)]))).toEqual([]);
  });
});

describe("guestRoundMark", () => {
  it("is answered only when the opponent was addressed", () => {
    expect(guestRoundMark({ opponent: true, claim: false, reasoning: false })).toBe("answered");
    expect(guestRoundMark({ opponent: false, claim: true, reasoning: true })).toBe("partial");
    expect(guestRoundMark({ opponent: false, claim: true, reasoning: false })).toBe("dropped");
  });
});

describe("shareText", () => {
  const input: ShareCardInput = { dayNumber: 71, side: "against", marks: ["answered", "partial", "dropped"], repaired: true };

  it("reads like a Wordle share: number, side, squares, repair, link", () => {
    expect(shareText(input, "https://x.test/s?n=71")).toBe(
      "Daily Debate #71 · Against\n🟩🟨🟥\nWeakness repaired ✓\nhttps://x.test/s?n=71",
    );
  });

  it("calls a sample-motion run practice, not a numbered daily", () => {
    expect(shareText({ ...input, dayNumber: undefined, repaired: false }, "u")).toBe("Daily Debate practice · Against\n🟩🟨🟥\nRepair still to do\nu");
  });

  it("adds the streak line from two days, and keeps it out of the share link", () => {
    expect(shareText({ ...input, streak: 12 }, "URL")).toBe(
      "Daily Debate #71 · Against\n🟩🟨🟥\nWeakness repaired ✓\n🔥 12-day streak\nURL",
    );
    expect(shareText({ ...input, streak: 1 }, "URL")).not.toContain("streak");
    expect(shareQuery({ ...input, streak: 12 })).toBe(shareQuery(input));
  });

  it("never contains anything but the fixed vocabulary", () => {
    const text = shareText(input, "URL");
    expect(text.replace(/Daily Debate #71 · Against|Weakness repaired ✓|URL|[🟩🟨🟥⬜\n]/gu, "")).toBe("");
  });
});

describe("shareQuery / parseShareQuery", () => {
  it("round-trips", () => {
    const input: ShareCardInput = { dayNumber: 71, side: "for", marks: ["answered", "none", "dropped"], repaired: false };
    expect(parseShareQuery(Object.fromEntries(new URLSearchParams(shareQuery(input))))).toEqual(input);
    expect(squares(input.marks)).toBe("🟩⬜🟥");
  });

  it("drops anything malformed instead of echoing it", () => {
    expect(parseShareQuery({ s: "x", g: "a" })).toBeNull();
    expect(parseShareQuery({ s: "f", g: "<script>" })).toBeNull();
    expect(parseShareQuery({ s: "f", g: "a".repeat(MAX_SHARE_ROUNDS + 1) })).toBeNull();
    expect(parseShareQuery({ s: "a", g: "ap", n: "-3" })).toEqual({ side: "against", marks: ["answered", "partial"], repaired: false });
    expect(parseShareQuery({ s: "a", g: "", n: "123456" })?.dayNumber).toBeUndefined();
  });
});

describe("shareImageCopy", () => {
  it("names the day, the side and the repair state for a real card", () => {
    const copy = shareImageCopy({ dayNumber: 12, side: "for", marks: ["answered", "dropped"], repaired: true });
    expect(copy.heading).toBe("Daily Debate #12");
    expect(copy.subline).toBe("Argued For");
    expect(copy.status).toBe("Weakness repaired ✓");
  });

  it("says practice, not a numbered daily, when the day number is omitted", () => {
    const copy = shareImageCopy({ side: "against", marks: [], repaired: false });
    expect(copy.heading).toBe("Daily Debate");
    expect(copy.subline).toBe("Argued Against");
    expect(copy.status).toBe("Repair still to do");
  });

  it("gives a bare link the neutral brand card, never a result nobody argued", () => {
    const copy = shareImageCopy(null);
    expect(copy.heading).toBe("Daily Debate");
    expect(copy.subline).toBe("One motion a day · about four minutes");
    expect(copy.status).toBeNull();
    expect(JSON.stringify(copy)).not.toContain("Argued");
    expect(JSON.stringify(copy)).not.toContain("Repair");
  });
});
