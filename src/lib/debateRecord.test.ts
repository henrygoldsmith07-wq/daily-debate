import { describe, expect, it, vi } from "vitest";
import { emptyGraph, type ArgGraph } from "./argGraph";
import {
  debateRecordFilename,
  debateRecordText,
  downloadTextFile,
  type DebateRecordInput,
} from "./debateRecord";

function sampleGraph(): ArgGraph {
  const base = emptyGraph();
  return {
    ...base,
    nodes: [
      {
        id: "o1",
        kind: "claim",
        owner: "ai",
        text: "Solar is too expensive.",
        round: 1,
      },
      {
        id: "u1",
        kind: "claim",
        owner: "a",
        text: "Costs have fallen sharply.",
        round: 1,
        citations: [{ sourceName: "NREL", homepage: "https://www.nrel.gov" }],
      },
      {
        id: "o2",
        kind: "counterclaim",
        owner: "ai",
        text: "Storage erases the saving.",
        round: 2,
      },
      {
        id: "r2",
        kind: "rebuttal",
        owner: "a",
        text: "Storage cost is spread over years.",
        round: 2,
        targets: ["o1"],
      },
      { id: "o3", kind: "claim", owner: "ai", text: "A final-round point.", round: 3 },
      { id: "u3", kind: "claim", owner: "a", text: "Weighing both factors.", round: 3 },
    ],
    evidenceStats: {
      ...base.evidenceStats,
      unsupportedClaimIds: ["u1"],
    },
  };
}

function sampleInput(overrides: Partial<DebateRecordInput> = {}): DebateRecordInput {
  return {
    view: {
      performanceScore: 72,
      totalScore: 300,
      bonusXP: 40,
      honestyNote: "3 rounds: a practice signal, not a measurement.",
      repaired: false,
      argGraph: sampleGraph(),
      snapshot: {
        highlight: { headline: "You answered the first point.", evidence: "1 of 2 chances taken." },
        weakness: { headline: "One point went unanswered.", whyItMatters: "Unanswered points decide rounds." },
        goalOutcome: {
          demonstrated: true,
          detail: "Answered 1 of 2 opponent moves.",
          provenance: "Focus seeded from your guest practice.",
        },
        uncertainty: ["Graph text was extracted by a model."],
      },
      summary: {
        overallFeedback: "A solid start.",
        strengths: ["Clear opening claim."],
        improvements: ["Answer the second move."],
      },
    },
    motion: {
      title: "This house would phase out cars",
      prompt: "Cities should prioritise walking and transit.",
      date: "2026-11-28",
    },
    formatLabel: "Daily Sprint",
    side: "for",
    retest: null,
    ...overrides,
  };
}

describe("debateRecordText", () => {
  it("writes one self-contained record from the canonical result data", () => {
    const text = debateRecordText(sampleInput());
    expect(text.startsWith("DAILY DEBATE - PRACTICE RECORD")).toBe(true);
    expect(text).toContain("Motion: This house would phase out cars");
    expect(text).toContain("Prompt: Cities should prioritise walking and transit.");
    expect(text).toContain("Date: 2026-11-28");
    expect(text).toContain("Format: Daily Sprint");
    expect(text).toContain("Your side: For");
    expect(text).toContain("Performance: 72/100");
    expect(text).toContain("Experience: +340 XP");
    expect(text).toContain("3 rounds: a practice signal, not a measurement.");
    expect(text).toContain("[seen] Answered 1 of 2 opponent moves.");
    expect(text).toContain("Focus seeded from your guest practice.");
    expect(text).toContain("You did well");
    expect(text).toContain("Main weakness");
    expect(text).toContain("Repair: not yet completed");
    expect(text).toContain("Read with care: Graph text was extracted by a model.");
  });

  it("carries the same flow marks and counts the on-screen sheet uses", () => {
    const text = debateRecordText(sampleInput());
    expect(text).toContain("Round 1");
    expect(text).toContain("ANSWERED (your reply in round 2)");
    expect(text).toContain("DROPPED - you had a later turn and did not answer it");
    expect(text).toContain("NO CHANCE TO ANSWER - final round, not counted against you");
    expect(text).toContain("No supporting evidence attached");
    expect(text).toContain(
      "Flow summary: 2 chances to answer, 1 answered, 1 dropped, 1 shown but not scored. 1 of 2 of your claims lacked attached support.",
    );
    expect(text).toContain("not from a model judging your wording");
  });

  it("gathers citations into a separate, honest reference list", () => {
    const text = debateRecordText(sampleInput());
    expect(text).toContain("Sources - reference list, not fact-checked");
    expect(text).toContain("1. NREL - https://www.nrel.gov/");
    expect(text).toContain("Used by 1 point(s); cited by: You.");
    expect(text).toContain("This record is a practice artefact");
  });

  it("reveals a retest verdict only when one is supplied", () => {
    const text = debateRecordText(
      sampleInput({
        retest: { outcome: "skill-observed", skillLabel: "Rebuttal", detail: "You answered the later move." },
      }),
    );
    expect(text).toContain("Repair retest - revealed after the debate");
    expect(text).toContain("skill-observed: Rebuttal - You answered the later move.");
    expect(debateRecordText(sampleInput())).not.toContain("Repair retest - revealed");
  });

  it("still produces an honest record when a debate has no graph or snapshot", () => {
    const input = sampleInput();
    input.view.argGraph = null;
    input.view.snapshot = null;
    input.view.summary = null;
    input.motion = { title: null, prompt: null, date: null };
    const text = debateRecordText(input);
    expect(text).toContain("Motion: Not recorded");
    expect(text).toContain("Date: Not dated");
    expect(text).toContain("No sources were attached to this debate.");
    expect(text).toContain("This record is a practice artefact");
    expect(text).not.toContain("Round flow");
  });
});

describe("debateRecordFilename", () => {
  it("uses only the date and side, never untrusted motion text", () => {
    expect(debateRecordFilename("2026-11-28T23:10:00Z", "for")).toBe("daily-debate-2026-11-28-for.txt");
    expect(debateRecordFilename(null, "against")).toBe("daily-debate-record-against.txt");
    expect(debateRecordFilename(undefined, null)).toBe("daily-debate-record-side-not-recorded.txt");
  });
});

describe("downloadTextFile", () => {
  it("downloads a UTF-8 text file, clicks it, then revokes the URL", () => {
    vi.useFakeTimers();
    const createdTags: string[] = [];
    const appended: unknown[] = [];
    const removed: unknown[] = [];
    const clicked: string[] = [];
    const revoked: string[] = [];
    // A holder object avoids TS narrowing a callback-assigned local to `never`.
    const captured: { blob: { parts: string[]; type: string } | null } = { blob: null };

    const link = {
      href: "",
      download: "",
      style: {} as Record<string, string>,
      click() {
        clicked.push(this.download);
      },
      remove() {
        removed.push(this);
      },
    };
    vi.stubGlobal("document", {
      createElement(tag: string) {
        createdTags.push(tag);
        return link;
      },
      body: {
        appendChild(el: unknown) {
          appended.push(el);
        },
      },
    });
    vi.stubGlobal(
      "Blob",
      class {
        parts: string[];
        type: string;
        constructor(parts: string[], options: { type: string }) {
          this.parts = parts;
          this.type = options.type;
        }
      },
    );
    vi.stubGlobal("URL", {
      createObjectURL(value: { parts: string[]; type: string }) {
        captured.blob = { parts: value.parts, type: value.type };
        return "blob:record";
      },
      revokeObjectURL(url: string) {
        revoked.push(url);
      },
    });

    try {
      downloadTextFile("hello record\n", "daily-debate-2026-11-28-for.txt");
      expect(createdTags).toEqual(["a"]);
      expect(captured.blob?.parts).toEqual(["hello record\n"]);
      expect(captured.blob?.type).toBe("text/plain;charset=utf-8");
      expect(link.href).toBe("blob:record");
      expect(link.download).toBe("daily-debate-2026-11-28-for.txt");
      expect(link.style.display).toBe("none");
      expect(appended).toEqual([link]);
      expect(clicked).toEqual(["daily-debate-2026-11-28-for.txt"]);
      expect(removed).toEqual([link]);
      expect(revoked).toEqual([]);
      vi.runAllTimers();
      expect(revoked).toEqual(["blob:record"]);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});
