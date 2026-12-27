import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  ledgerFails: false,
  repairsFail: false,
  drillsFail: false,
  observedLegacyRetest: false,
  completeRetest: vi.fn(async () => ({ ok: true as const })),
  started: [] as string[],
  drillsGate: null as Promise<void> | null,
  onAllStarted: null as (() => void) | null,
}));

const emptyLedger = {
  debates: 0,
  improvements: [],
  regressions: [],
  metrics: {},
  points: [],
};

const observedLegacyPoint = {
  debateId: "assigned-legacy",
  topicId: "topic-later",
  completedAt: "2026-06-03T10:00:00Z",
  repairRetest: {
    repairResultId: "oldest",
    repairDebateId: "repair-oldest",
    targetKind: "evidence",
    attemptedAt: "2026-06-01T10:00:00Z",
  },
  metrics: {
    unsupportedClaimRate: 0.2,
  },
  opportunities: {
    majorClaims: 2,
    opponentMoves: 1,
  },
};

vi.mock("./skillLedgerServer", () => ({
  buildLedgerForUser: async () => {
    if (h.ledgerFails) throw new Error("ledger down");
    return h.observedLegacyRetest
      ? { ...emptyLedger, debates: 1, points: [observedLegacyPoint] }
      : emptyLedger;
  },
}));

vi.mock("./repairRetestServer", () => ({
  unresolvedRepairRetestAnchors: async () => {
    if (h.repairsFail) throw new Error("repair store down");
    return [
      {
        repairResultId: "oldest",
        debateId: "repair-oldest",
        targetKind: "evidence",
        attemptedAt: "2026-06-01T10:00:00Z",
        topicId: "topic-today",
      },
      {
        repairResultId: "eligible",
        debateId: "repair-eligible",
        targetKind: "rebuttal",
        attemptedAt: "2026-06-02T10:00:00Z",
        topicId: "topic-old",
      },
    ];
  },
  completeRepairRetestAssignment: h.completeRetest,
  failedRetestVerdictsForUser: async () => {
    h.started.push("verdicts");
    if (h.started.length === 3) h.onAllStarted?.();
    return [];
  },
}));

vi.mock("./adaptiveCoachServer", () => ({
  latestDrillOutcomes: async () => {
    h.started.push("drills");
    if (h.started.length === 3) h.onAllStarted?.();
    if (h.drillsGate) await h.drillsGate;
    if (h.drillsFail) throw new Error("drills down");
    return { evidence: 0.1 };
  },
}));

vi.mock("./loopChainServer", () => ({
  loadLoopChain: async () => {
    h.started.push("chain");
    if (h.started.length === 3) h.onAllStarted?.();
    return [];
  },
}));

import { loadCoachingContext } from "./coachingContextServer";

describe("loadCoachingContext", () => {
  afterEach(() => vi.useRealTimers());

  beforeEach(() => {
    // Fixtures are dated June 2026; pin "now" so the 14-day retest expiry
    // does not release them as the calendar moves on.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-05T12:00:00Z"));
    h.ledgerFails = false;
    h.repairsFail = false;
    h.drillsFail = false;
    h.observedLegacyRetest = false;
    h.completeRetest.mockClear();
    h.started = [];
    h.drillsGate = null;
    h.onAllStarted = null;
  });

  it("selects the oldest repair that is eligible on the current topic", async () => {
    const result = await loadCoachingContext("u1", { currentTopicId: "topic-today" });
    expect(result.status).toBe("ok");
    expect(result.pendingRetests.map((r) => r.repairResultId)).toEqual(["oldest", "eligible"]);
    expect(result.selectedRetest?.repairResultId).toBe("eligible");
  });


  it("keeps ordinary coaching-context reads side-effect free", async () => {
    h.observedLegacyRetest = true;
    const result = await loadCoachingContext("u1", { currentTopicId: "topic-today" });

    expect(result.status).toBe("ok");
    expect(h.completeRetest).not.toHaveBeenCalled();
  });

  it("reconciles a legacy observable retest only for an explicit mutating caller", async () => {
    h.observedLegacyRetest = true;
    const result = await loadCoachingContext("u1", {
      currentTopicId: "topic-today",
      reconcileLegacyRetests: true,
    });

    expect(result.status).toBe("ok");
    expect(h.completeRetest).toHaveBeenCalledWith({
      userId: "u1",
      repairResultId: "oldest",
      assignedDebateId: "assigned-legacy",
      completedAt: "2026-06-03T10:00:00Z",
      observable: true,
      demonstrated: null,
    });
  });

  it("reports repair-store failure as partial without inventing a pending retest", async () => {
    h.repairsFail = true;
    const result = await loadCoachingContext("u1", { currentTopicId: "topic-new" });
    expect(result.status).toBe("partial");
    expect(result.degradationReasons).toContain("repair-retest-unavailable");
    expect(result.selectedRetest).toBeNull();
  });

  it("starts the drill, verdict and loop-chain reads together", async () => {
    let releaseDrills!: () => void;
    h.drillsGate = new Promise<void>((resolve) => {
      releaseDrills = resolve;
    });
    const allStarted = new Promise<void>((resolve) => {
      h.onAllStarted = resolve;
    });
    const pending = loadCoachingContext("u1");
    await allStarted;
    expect(h.started).toEqual(["drills", "verdicts", "chain"]);
    releaseDrills();
    const result = await pending;
    expect(result.status).toBe("ok");
    expect(result.drillOutcomes).toEqual({ evidence: 0.1 });
  });

  it("reports drill-outcome failure as partial", async () => {
    h.drillsFail = true;
    const result = await loadCoachingContext("u1");
    expect(result.status).toBe("partial");
    expect(result.degradationReasons).toContain("drill-outcomes-unavailable");
    expect(result.drillOutcomes).toEqual({});
  });

  it("reports ledger failure as unavailable instead of an empty ledger", async () => {
    h.ledgerFails = true;
    const result = await loadCoachingContext("u1");
    expect(result.status).toBe("unavailable");
    expect(result.ledger).toBeNull();
    expect(result.degradationReasons).toContain("skill-ledger-unavailable");
  });
});
