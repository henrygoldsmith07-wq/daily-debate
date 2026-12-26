import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  s: {
    user: { id: "a" } as { id: string } | null,
    match: { data: null as Row | null, error: null as unknown },
    existingTurns: { data: [] as Row[], error: null as unknown },
    insertedTurn: { data: null as Row | null, error: null as unknown },
    topic: { data: null as Row | null, error: null as unknown },
    allTurns: { data: [] as Row[], error: null as unknown },
    updatedMatch: { data: null as Row | null, error: null as unknown },
    profile: { data: null as Row | null, error: null as unknown },
    issued: [] as string[],
    gates: {} as Record<string, Promise<void>>,
  },
}));

function builder(client: "db" | "service", table: string) {
  const q = { op: "select", orders: [] as string[] };
  const b: Record<string, unknown> = {};
  const key = () => `${client}.${table}.${q.op}${q.orders.includes("round_number") ? ".transcript" : ""}`;
  const run = async () => {
    h.s.issued.push(key());
    const gate = h.s.gates[key()];
    if (gate) await gate;
    if (client === "db" && table === "pvp_matches" && q.op === "select") return h.s.match;
    if (client === "db" && table === "pvp_turns" && q.op === "select") return h.s.existingTurns;
    if (client === "db" && table === "pvp_turns" && q.op === "insert") return h.s.insertedTurn;
    if (client === "service" && table === "daily_topics" && q.op === "select") return h.s.topic;
    if (client === "service" && table === "pvp_turns" && q.op === "select") return h.s.allTurns;
    if (client === "service" && table === "pvp_matches" && q.op === "update") return h.s.updatedMatch;
    if (client === "service" && table === "profiles" && q.op === "select") return h.s.profile;
    return { data: null, error: null };
  };
  b.select = () => b;
  b.eq = () => b;
  b.order = (col: string) => {
    q.orders.push(col);
    return b;
  };
  b.insert = () => {
    q.op = "insert";
    return b;
  };
  b.update = () => {
    q.op = "update";
    return b;
  };
  b.single = () => run();
  b.maybeSingle = () => run();
  b.then = (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) => run().then(resolve, reject);
  return b;
}

vi.mock("@/lib/backend/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: h.s.user } }) },
    from: (table: string) => builder("db", table),
  }),
  createServiceClient: () => ({
    from: (table: string) => builder("service", table),
    rpc: async () => ({ data: 100, error: null }),
  }),
}));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: async () => null,
  checkRateLimitKey: async () => ({ ok: true, retryAfterSeconds: 0 }),
}));
vi.mock("@/lib/spendCap", () => ({
  ensureSpendWithinCap: async () => {},
  isSpendCapError: () => false,
  retryAfterSecondsToReset: () => 60,
}));
vi.mock("@/lib/ensembleJudge", () => ({
  liveEnsembleJudge: async () => ({}),
  verdictFromEnsemble: () => ({
    winner: "a",
    playerAScore: 70,
    playerBScore: 60,
    rationale: "ok",
    isTie: false,
    scoreStatus: "scored",
  }),
}));

import { POST } from "./route";

const activeMatch = (overrides: Row = {}): Row => ({
  id: "m1",
  topic_id: "t1",
  status: "active",
  player_a: "a",
  player_b: "b",
  player_a_side: "for",
  current_round: 1,
  round_limit: 3,
  current_turn_player: "a",
  turn_started_at: new Date().toISOString(),
  judge_verdict: null,
  ...overrides,
});

const call = (body: Row) =>
  POST(
    new Request("http://localhost/api/pvp/m1/turn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ matchId: "m1" }) },
  );

beforeEach(() => {
  h.s.user = { id: "a" };
  h.s.match = { data: activeMatch(), error: null };
  h.s.existingTurns = { data: [], error: null };
  h.s.insertedTurn = {
    data: { id: "turn-1", match_id: "m1", player_id: "a", round_number: 1, message: "A new argument." },
    error: null,
  };
  h.s.topic = { data: { id: "t1", title: "Motion", prompt: "Prompt" }, error: null };
  h.s.allTurns = { data: [], error: null };
  h.s.updatedMatch = { data: { id: "m1", status: "completed" }, error: null };
  h.s.profile = {
    data: { total_points: 10, last_activity_date: null, current_streak: 0, longest_streak: 0 },
    error: null,
  };
  h.s.issued = [];
  h.s.gates = {};
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/pvp/[matchId]/turn", () => {
  it("401s signed-out callers", async () => {
    h.s.user = null;
    expect((await call({ message: "Hello" })).status).toBe(401);
  });

  it("404s a missing match", async () => {
    h.s.match = { data: null, error: null };
    expect((await call({ message: "Hello" })).status).toBe(404);
  });

  it("409s when it is not the caller's turn", async () => {
    h.s.match = { data: activeMatch({ current_turn_player: "b" }), error: null };
    expect((await call({ message: "Hello" })).status).toBe(409);
  });

  it("400s a verbatim repeat of the caller's previous turn", async () => {
    h.s.existingTurns = {
      data: [{ id: "t0", player_id: "a", round_number: 1, message: "Same point again." }],
      error: null,
    };
    const res = await call({ message: "Same point again." });
    expect(res.status).toBe(400);
  });

  it("issues the existing-turns read while the match read is still pending", async () => {
    let releaseMatch!: () => void;
    h.s.gates["db.pvp_matches.select"] = new Promise<void>((resolve) => {
      releaseMatch = resolve;
    });
    const pending = call({ message: "A new argument." });
    for (let i = 0; i < 60 && !h.s.issued.includes("db.pvp_turns.select"); i++) await Promise.resolve();
    expect(h.s.issued).toContain("db.pvp_matches.select");
    expect(h.s.issued).toContain("db.pvp_turns.select");
    releaseMatch();
    const res = await pending;
    expect(res.status).toBe(200);
    expect((await res.json()).matchComplete).toBe(false);
  });

  it("issues the transcript read while the topic read is still pending on the final turn", async () => {
    h.s.user = { id: "b" };
    h.s.match = { data: activeMatch({ current_turn_player: "b", current_round: 3, round_limit: 3 }), error: null };
    let releaseTopic!: () => void;
    h.s.gates["service.daily_topics.select"] = new Promise<void>((resolve) => {
      releaseTopic = resolve;
    });
    const pending = call({ message: "Final rebuttal." });
    for (let i = 0; i < 80 && !h.s.issued.includes("service.pvp_turns.select.transcript"); i++) await Promise.resolve();
    expect(h.s.issued).toContain("service.daily_topics.select");
    expect(h.s.issued).toContain("service.pvp_turns.select.transcript");
    releaseTopic();
    const res = await pending;
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.matchComplete).toBe(true);
    expect(body.verdict.winner).toBe("a");
  });
});
