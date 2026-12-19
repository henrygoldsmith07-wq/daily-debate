import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const state = {
    user: { id: "11111111-1111-4111-8111-111111111111" } as { id: string } | null,
    existing: null as Record<string, unknown> | null,
    // The pending deliberate retest, when one exists.
    selectedRetest: null as Record<string, unknown> | null,
    // Repair-outcome steering inputs from the coaching context.
    reRepairDimensions: [] as string[],
    repairedDimensions: [] as string[],
  };
  const insert = vi.fn(async (value: Record<string, unknown>) => ({
    data: { id: "assignment-1", status: "open", ...value, before_score: value.before_score ?? null },
    error: null,
  }));
  const update = vi.fn(async (value: Record<string, unknown>) => ({
    data: { ...(state.existing ?? {}), ...value },
    error: null,
  }));

  function from(table: string) {
    if (table === "profiles") {
      const builder = {
        select() { return builder; },
        eq() { return builder; },
        async single() { return { data: { timezone: "Europe/London" }, error: null }; },
      };
      return builder;
    }

    if (table === "drill_assignments") {
      const filters = new Map<string, unknown>();
      let pendingInsert: Record<string, unknown> | null = null;
      let pendingUpdate: Record<string, unknown> | null = null;
      const builder = {
        select() { return builder; },
        eq(column: string, value: unknown) { filters.set(column, value); return builder; },
        insert(value: Record<string, unknown>) { pendingInsert = value; return builder; },
        update(value: Record<string, unknown>) { pendingUpdate = value; return builder; },
        async maybeSingle() {
          return { data: state.existing, error: null };
        },
        async single() {
          if (pendingInsert) return insert(pendingInsert);
          if (pendingUpdate) return update(pendingUpdate);
          return { data: state.existing, error: null };
        },
      };
      return builder;
    }

    throw new Error(`Unexpected table: ${table}`);
  }

  return { state, insert, update, from };
});

vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: vi.fn(async () => null) }));
vi.mock("@/lib/currentViewer", () => ({
  getCurrentUser: vi.fn(async () => h.state.user),
}));
vi.mock("@/lib/dailyTopic", () => ({
  getTodayTopic: vi.fn(async () => ({ id: "topic-1" })),
}));
vi.mock("@/lib/timeZone", () => ({
  normalizeIanaTimeZone: vi.fn((value: unknown) => typeof value === "string" ? value : "UTC"),
  dateKeyInTimeZone: vi.fn(() => "2026-09-28"),
}));
vi.mock("@/lib/coachingContextServer", () => ({
  loadCoachingContext: vi.fn(async () => ({
    ledger: { points: [], debates: 4 },
    drillOutcomes: {},
    repairAnchors: h.state.selectedRetest
      ? [{
          repairResultId: "repair-1",
          debateId: "d1",
          targetKind: "evidence",
          attemptedAt: "2026-01-01T00:00:00Z",
          topicId: "topic-1",
        }]
      : [],
    // The pending queue is what decides the exclusion: the topic-eligible
    // retest can be empty on the very day the debate becomes the test.
    pendingRetests: h.state.selectedRetest ? [h.state.selectedRetest] : [],
    selectedRetest: h.state.selectedRetest,
    reRepairDimensions: h.state.reRepairDimensions,
    repairedDimensions: h.state.repairedDimensions,
    status: "ok",
    degradationReasons: [],
  })),
}));
vi.mock("@/lib/adaptiveCoach", () => ({
  DIMENSION_LABELS: { evidence: "Evidence", rebuttal: "Rebuttal" },
  buildCoachProfile: vi.fn(() => ({
    dims: [
      { key: "evidence", label: "Evidence", score: 42, hasData: true },
      { key: "rebuttal", label: "Rebuttal", score: 61, hasData: true },
    ],
    slopes: { evidence: -0.01, rebuttal: 0 },
  })),
  // Mirrors the real selector's priority order: the skill under silent test
  // is never the focus, a failed-retest skill wins ahead of the ledger
  // ordering, a transferred repair steps aside.
  selectFocus: vi.fn((
    dims: Array<{ key: string }>,
    _slopes: unknown,
    _outcomes: unknown,
    exclude?: readonly string[] | null,
    reRepair?: readonly string[] | null,
    repaired?: readonly string[] | null,
  ) => {
    const pool = dims.filter((d) => !exclude?.includes(d.key));
    const reRepairFocus = (reRepair ?? [])
      .map((key) => pool.find((d) => d.key === key))
      .find(Boolean);
    if (reRepairFocus) {
      return {
        focus: reRepairFocus,
        reason: "your last repair did not show up in a later debate (unvalidated single retest) — try it again",
        steering: "re_repair",
      };
    }
    const repairedSet = new Set(repaired ?? []);
    const others = pool.filter((d) => !repairedSet.has(d.key));
    return {
      focus: (others.length ? others : pool)[0] ?? null,
      reason: "lowest profile dimension (42/100)",
      steering: others.length && others.length !== pool.length ? "moved_on" : "lowest",
    };
  }),
  todaysDrill: vi.fn(() => ({
    minutes: 2,
    title: "Ground one claim",
    prompt: "Support one claim with evidence.",
  })),
}));
vi.mock("@/lib/backend/server", () => ({
  createServiceClient: vi.fn(() => ({ from: h.from })),
}));

import { GET, POST } from "./route";

beforeEach(() => {
  h.state.user = { id: "11111111-1111-4111-8111-111111111111" };
  h.state.existing = null;
  h.state.selectedRetest = null;
  h.state.reRepairDimensions = [];
  h.state.repairedDimensions = [];
  h.insert.mockClear();
  h.update.mockClear();
});

describe("/api/coach/today", () => {
  it("keeps GET side-effect free and returns a drill proposal", async () => {
    const response = await GET(new Request("https://daily-debate.test/api/coach/today"));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      assignment: null,
      activationRequired: true,
      proposal: {
        dimension: "evidence",
        title: "Ground one claim",
      },
    });
    expect(h.insert).not.toHaveBeenCalled();
    expect(h.update).not.toHaveBeenCalled();
  });

  it("persists the proposed drill only after explicit POST activation", async () => {
    const response = await POST(new Request("https://daily-debate.test/api/coach/today", { method: "POST" }));

    expect(response.status).toBe(200);
    expect(h.insert).toHaveBeenCalledTimes(1);
    expect(h.insert).toHaveBeenCalledWith(expect.objectContaining({
      user_id: h.state.user!.id,
      dimension: "evidence",
      assigned_date: "2026-09-28",
    }));
    expect(await response.json()).toMatchObject({
      activationRequired: false,
      assignment: {
        id: "assignment-1",
        dimension: "evidence",
        status: "open",
      },
    });
  });

  it("keeps the skill under silent test out of the drill and out of the response", async () => {
    // A pending retest on Evidence. The drill must not train Evidence, and
    // the response must not name it — this is a pre-debate surface
    // (retestDisclosure.ts).
    h.state.selectedRetest = {
      repairResultId: "repair-1",
      debateId: "d1",
      dimension: "evidence",
      label: "Evidence",
      topicId: "topic-1",
      attemptedAt: "2026-01-01T00:00:00Z",
    };
    const response = await GET(new Request("https://daily-debate.test/api/coach/today"));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.retest).toBeUndefined();
    expect(body.proposal?.dimension).not.toBe("evidence");
    expect(body.proposal?.dimension).toBe("rebuttal");
    expect(body.focusReason).not.toMatch(/retest/i);
    expect(JSON.stringify(body)).not.toMatch(/deliberate retest/i);
  });

  it("routes the drill back to a skill whose repair failed its retest", async () => {
    // Rebuttal's repair did not show up in a later debate. The drill must
    // follow the debate focus (startDebate.ts) and re-train Rebuttal instead
    // of silently re-drilling the ledger's lowest skill (Evidence).
    h.state.reRepairDimensions = ["rebuttal"];
    const response = await GET(new Request("https://daily-debate.test/api/coach/today"));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.proposal?.dimension).toBe("rebuttal");
    expect(body.focusReason).toMatch(/repair did not show up/i);
  });

  it("moves the drill off a skill whose repair transferred", async () => {
    // Evidence just repaired successfully (single retest). With Rebuttal
    // still weak, the drill steps aside to Rebuttal instead of re-drilling a
    // skill that just moved.
    h.state.repairedDimensions = ["evidence"];
    const response = await GET(new Request("https://daily-debate.test/api/coach/today"));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.proposal?.dimension).toBe("rebuttal");
  });
});
