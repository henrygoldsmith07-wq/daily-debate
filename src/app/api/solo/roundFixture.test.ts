/**
 * Fixture-driven, end-to-end solo debate round.
 *
 * Drives the REAL route handlers (start -> turn -> finish) with a stateful
 * in-memory backend and deterministic AI fixtures. No database, no provider
 * keys: the point is to prove the normal entry point carries a prompt through
 * contributions to a closing summary, and that duplicate submissions, a closed
 * round, reload and the UTC date rollover behave correctly.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const DAY_1 = "2026-11-30";
const DAY_2 = "2026-12-01";
const TOPIC_1 = {
  id: "topic-day-1",
  topic_date: DAY_1,
  title: "Cap city bus fares",
  prompt: "Should the city cap bus fares at two pounds?",
  category: "public policy",
  sources: [],
  created_at: "2026-11-29T20:00:00.000Z",
};
const TOPIC_2 = {
  id: "topic-day-2",
  topic_date: DAY_2,
  title: "Ban facial recognition",
  prompt: "Should facial recognition be banned in public spaces?",
  category: "civil liberties",
  sources: [],
  created_at: "2026-11-30T20:00:00.000Z",
};
const CONTRIBUTIONS = [
  "Commuters cannot absorb another fare rise and the council should cap the price at two pounds.",
  "A cap would force subsidies that crowd out school funding and road repairs next year.",
  "The subsidy is smaller than the overtime the council already pays for traffic delays.",
];
const USER = { id: "learner-1" };

interface Row {
  [key: string]: unknown;
}
interface Filter {
  op: string;
  col: string;
  value: unknown;
  extra?: unknown;
}

const h = vi.hoisted(() => {
  const state = {
    topics: [] as Row[],
    debates: [] as Row[],
    turns: [] as Row[],
    now: "2026-11-30T23:50:00.000Z",
    roundCounter: 0,
    openingCalls: 0,
    turnCalls: 0,
    summaryCalls: 0,
    summaryInputs: [] as Array<{ topicTitle: string; turns: Array<{ speaker: string; round: number; message: string }> }>,
  };

  function matches(row: Row, filters: Filter[]): boolean {
    return filters.every(({ op, col, value, extra }) => {
      if (op === "eq") return row[col] === value;
      if (op === "neq") return row[col] !== value;
      if (op === "in") return Array.isArray(value) && value.includes(row[col]);
      if (op === "is") return value === null ? row[col] === null || row[col] === undefined : row[col] === value;
      if (op === "not") {
        if (extra === "is" && value === null) return !(row[col] === null || row[col] === undefined);
        return row[col] !== value;
      }
      return true;
    });
  }

  function from(table: string) {
    const filters: Filter[] = [];
    let sort: { col: string; ascending: boolean } | null = null;
    let rowLimit: number | null = null;
    const result = (): { data: Row[]; error: null } => {
      let rows = (table === "daily_topics" ? state.topics : table === "solo_debates" ? state.debates : table === "solo_debate_turns" ? state.turns : []).filter((row) => matches(row, filters));
      if (sort) {
        rows = [...rows].sort((a, b) => {
          const av = String(a[sort!.col] ?? "");
          const bv = String(b[sort!.col] ?? "");
          const cmp = av < bv ? -1 : av > bv ? 1 : 0;
          return sort!.ascending ? cmp : -cmp;
        });
      }
      if (rowLimit !== null) rows = rows.slice(0, rowLimit);
      return { data: rows, error: null };
    };
    const single = async () => {
      const rows = result().data;
      return rows.length === 1
        ? { data: rows[0], error: null }
        : { data: null, error: { message: rows.length ? "multiple rows" : "no rows" } };
    };
    const maybeSingle = async () => {
      const rows = result().data;
      return { data: rows[0] ?? null, error: null };
    };
    const builder = {
      select() { return builder; },
      eq(col: string, value: unknown) { filters.push({ op: "eq", col, value }); return builder; },
      neq(col: string, value: unknown) { filters.push({ op: "neq", col, value }); return builder; },
      in(col: string, value: unknown) { filters.push({ op: "in", col, value }); return builder; },
      is(col: string, value: unknown) { filters.push({ op: "is", col, value }); return builder; },
      not(col: string, op: unknown, value: unknown) { filters.push({ op: "not", col, value, extra: op }); return builder; },
      order(col: string, opts?: { ascending?: boolean }) { sort = { col, ascending: opts?.ascending !== false }; return builder; },
      limit(n: number) { rowLimit = n; return builder; },
      single,
      maybeSingle,
      // The routes await builders directly in several places (no terminal call).
      then(onfulfilled: (v: { data: Row[]; error: null }) => unknown, onrejected?: (e: unknown) => unknown) {
        return Promise.resolve(result()).then(onfulfilled, onrejected);
      },
      catch(onrejected: (e: unknown) => unknown) { return Promise.resolve(result()).catch(onrejected); },
      finally(fn: () => void) { return Promise.resolve(result()).finally(fn); },
    };
    return builder;
  }

  function rpc(name: string, args: Record<string, unknown> = {}) {
    switch (name) {
      case "claim_solo_debate_start":
        return Promise.resolve({ data: { claimed: true, debateId: null }, error: null });
      case "complete_solo_debate_start": {
        const id = `debate-${state.debates.length + 1}`;
        const debate: Row = {
          id,
          user_id: args.p_user_id,
          topic_id: args.p_topic_id,
          status: "active",
          side: args.p_side,
          format: args.p_format,
          persona: args.p_persona,
          difficulty: args.p_difficulty,
          round_count: 1,
          coaching: args.p_coaching ?? null,
          created_at: state.now,
          completed_at: null,
          result_payload: null,
        };
        const turn: Row = {
          id: `${id}-turn-1`,
          debate_id: id,
          round_number: 1,
          user_message: null,
          staged_user_message: null,
          ai_message: args.p_ai_message,
          feedback: null,
          turn_score: null,
          assessment: null,
          training_meta: null,
          created_at: state.now,
        };
        state.debates.push(debate);
        state.turns.push(turn);
        return Promise.resolve({ data: { ok: true, debate, turn }, error: null });
      }
      case "release_solo_debate_start":
        return Promise.resolve({ data: true, error: null });
      case "claim_solo_turn_submission": {
        const turn = state.turns.find((t) => t.id === args.p_turn_id);
        if (!turn) return Promise.resolve({ data: { claimed: false, reason: "stale-turn" }, error: null });
        turn.staged_user_message = args.p_user_message;
        return Promise.resolve({
          data: {
            claimed: true,
            staged: {
              userMessage: args.p_user_message,
              modeId: args.p_mode,
              scores: JSON.parse(String(args.p_scores ?? "{}")),
              turnScore: args.p_turn_score,
              assessment: JSON.parse(String(args.p_assessment ?? "null")),
              trainingMeta: JSON.parse(String(args.p_training_meta ?? "{}")),
              submittedAt: null,
            },
          },
          error: null,
        });
      }
      case "finalize_solo_turn_submission": {
        const turn = state.turns.find((t) => t.id === args.p_turn_id);
        if (!turn) return Promise.resolve({ data: { saved: false }, error: null });
        turn.user_message = turn.staged_user_message;
        turn.staged_user_message = null;
        turn.feedback = args.p_feedback;
        const debate = state.debates.find((d) => d.id === turn.debate_id)!;
        let nextTurn: Row | null = null;
        if (args.p_next_round_number !== null && args.p_next_round_number !== undefined) {
          nextTurn = {
            id: `${turn.debate_id}-turn-${args.p_next_round_number}`,
            debate_id: turn.debate_id,
            round_number: args.p_next_round_number,
            user_message: null,
            staged_user_message: null,
            ai_message: args.p_next_ai_message,
            feedback: null,
            turn_score: null,
            assessment: null,
            training_meta: null,
            created_at: state.now,
          };
          state.turns.push(nextTurn);
          debate.round_count = Number(args.p_next_round_number);
        }
        // The turn route computes the deterministic assessment and score; keep
        // them on the row so finalization merges the real graphs.
        const stagedScores = (args as Record<string, unknown>).__scores;
        void stagedScores;
        return Promise.resolve({ data: { saved: true, completedTurn: turn, nextTurn }, error: null });
      }
      case "release_solo_turn_submission": {
        const turn = state.turns.find((t) => t.id === args.p_turn_id);
        if (turn) turn.staged_user_message = null;
        return Promise.resolve({ data: true, error: null });
      }
      case "claim_solo_debate_finalization":
        return Promise.resolve({ data: true, error: null });
      case "refresh_solo_debate_finalization":
        return Promise.resolve({ data: true, error: null });
      case "finalize_solo_debate_v4": {
        const debate = state.debates.find((d) => d.id === args.p_debate_id);
        if (!debate) return Promise.resolve({ data: null, error: { message: "no debate" } });
        debate.status = "completed";
        debate.completed_at = String(args.p_completed_at);
        debate.result_payload = JSON.parse(String(args.p_result_payload ?? "{}"));
        return Promise.resolve({ data: true, error: null });
      }
      case "release_solo_debate_finalization":
        return Promise.resolve({ data: true, error: null });
      default:
        return Promise.resolve({ data: null, error: null });
    }
  }

  return { state, from, rpc };
});

// This local install has no `next` package; provide the tiny surface the
// route handlers use so the fixture exercises the real handlers, not stubs.
vi.mock("next/server", () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number; headers?: Record<string, string> }) =>
      new Response(JSON.stringify(body), {
        status: init?.status ?? 200,
        headers: init?.headers as Record<string, string> | undefined,
      }),
  },
  after: (fn: () => Promise<void> | void) => { void fn; },
}));

vi.mock("@/lib/backend/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: USER } }) },
    from: h.from,
    rpc: h.rpc,
  })),
  createServiceClient: vi.fn(async () => ({ from: h.from, rpc: h.rpc })),
}));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: vi.fn(async () => null),
  checkRateLimitKey: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/dailyTopic", () => ({ FALLBACK_IN_MEMORY_TOPIC_ID: "fallback-in-memory" }));
vi.mock("@/lib/coachingContextServer", () => ({
  loadCoachingContext: vi.fn(async () => ({
    ledger: null,
    degradationReasons: [],
    pendingRetests: [],
    selectedRetest: null,
    drillOutcomes: [],
    reRepairDimensions: [],
    repairedDimensions: [],
    repairAnchors: [],
  })),
}));
vi.mock("@/lib/argumentRouting", () => ({
  classifyArgumentBatchDetailed: vi.fn(async () => { throw new Error("routing skipped in fixture"); }),
  recordRoutingTelemetry: vi.fn(),
  routeClassifiedArguments: vi.fn(),
  routingSummary: vi.fn(),
}));
vi.mock("@/lib/openrouter", () => ({
  debateOpening: vi.fn(async () => {
    h.state.openingCalls++;
    return "Fixture opening: I will argue against the motion and test your case.";
  }),
  debateTurn: vi.fn(async (params: { history: unknown[] }) => {
    h.state.turnCalls++;
    const round = Math.floor(params.history.length / 2) + 1;
    return {
      feedback: `Fixture feedback for round ${round}.`,
      aiMessage: `AI opponent (round ${round}): a fixture objection that the learner must answer.`,
    };
  }),
  debateTurnStream: vi.fn(),
  summarizeSoloDebate: vi.fn(async (params: {
    topicTitle: string;
    turns: Array<{ speaker: string; round: number; message: string }>;
  }) => {
    h.state.summaryCalls++;
    h.state.summaryInputs.push(params);
    const rows = params.turns;
    const credits = rows.map((r) => `${r.speaker} (round ${r.round})`).join("; ");
    const firstUser = rows.find((r) => r.speaker === "User");
    const firstAi = rows.find((r) => r.speaker.startsWith("AI"));
    return {
      overallFeedback: `On the motion "${params.topicTitle}", the supplied contributions came from ${credits}. This generated summary keeps that attribution.`,
      strengths: [firstUser ? `${firstUser.speaker} (round ${firstUser.round}): ${firstUser.message}` : "No user contribution."],
      improvements: [firstAi ? `${firstAi.speaker} (round ${firstAi.round}): ${firstAi.message}` : "No opponent contribution."],
    };
  }),
}));

import { POST as startRound } from "./start/route";
import { POST as submitTurn } from "./[debateId]/turn/route";
import { POST as finishRound } from "./[debateId]/finish/route";

function jsonRequest(body: unknown, path: string) {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function start() {
  const res = await startRound(jsonRequest({ topicId: TOPIC_1.id, side: "for", format: "sprint" }, "/api/solo/start"));
  expect(res.status).toBe(200);
  return (await res.json()) as { debate: { id: string }; turn: { id: string } };
}

async function answer(debateId: string, turnId: string, message: string) {
  return submitTurn(
    jsonRequest({ message, expectedTurnId: turnId }, `/api/solo/${debateId}/turn`),
    { params: Promise.resolve({ debateId }) },
  );
}

async function completeRound(debateId: string) {
  const res = await finishRound(jsonRequest({}, `/api/solo/${debateId}/finish`), {
    params: Promise.resolve({ debateId }),
  });
  expect(res.status).toBe(200);
  return (await res.json()) as {
    summary: { overallFeedback: string; strengths: string[]; improvements: string[] };
    snapshot: { secondary: { overallFeedback: string; strengths: string[]; improvements: string[] } };
    [key: string]: unknown;
  };
}

beforeEach(() => {
  h.state.topics = [{ ...TOPIC_1 }, { ...TOPIC_2 }];
  h.state.debates = [];
  h.state.turns = [];
  h.state.now = "2026-11-30T23:50:00.000Z";
  h.state.roundCounter = 0;
  h.state.openingCalls = 0;
  h.state.turnCalls = 0;
  h.state.summaryCalls = 0;
  h.state.summaryInputs = [];
  vi.useFakeTimers();
  vi.setSystemTime(new Date(h.state.now));
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("fixture solo round — prompt to closing summary", () => {
  it("M1 carries the daily prompt through every contribution to an attributed summary", async () => {
    const started = await start();
    const debateId = started.debate.id;

    const opening = h.state.turns.find((t) => t.id === started.turn.id)!;
    expect(opening.ai_message).toContain("Fixture opening");
    expect(h.state.debates[0].topic_id).toBe(TOPIC_1.id);

    let turnId = started.turn.id;
    const committed: string[] = [];
    for (let round = 1; round <= 3; round++) {
      const res = await answer(debateId, turnId, CONTRIBUTIONS[round - 1]);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { completedTurn: Row; nextTurn: Row | null; debateComplete: boolean };
      committed.push(String(body.completedTurn.user_message));
      expect(body.completedTurn.round_number).toBe(round);
      if (body.nextTurn) turnId = String(body.nextTurn.id);
    }
    expect(committed).toEqual(CONTRIBUTIONS);
    expect(h.state.turnCalls).toBe(2); // final round needs no opponent call

    const result = await completeRound(debateId);
    expect(h.state.summaryCalls).toBe(1);
    const input = h.state.summaryInputs[0];
    expect(input.topicTitle).toBe(TOPIC_1.title);
    expect(input.turns.filter((t) => t.speaker === "User")).toHaveLength(3);
    expect(input.turns.filter((t) => t.speaker.startsWith("AI"))).toHaveLength(3);

    // The closing summary is generated text, but it retains attribution to
    // the supplied contributions (speaker + round) and the actual text.
    // The transcript rows supply "User" and "AI (opposing)" labels with their
    // round numbers; the generated summary must keep exactly that attribution.
    expect(result.summary.overallFeedback).toContain("User (round 1)");
    expect(result.summary.overallFeedback).toContain("AI (opposing) (round 2)");
    expect(result.summary.strengths[0]).toContain("User (round 1): " + CONTRIBUTIONS[0]);
    expect(result.summary.improvements[0]).toContain("AI (opposing) (round 1): ");
    expect(result.snapshot.secondary).toEqual(result.summary);
  });

  it("M2 replays a duplicate submission instead of adding a second contribution", async () => {
    const started = await start();
    const debateId = started.debate.id;
    const first = await answer(debateId, started.turn.id, CONTRIBUTIONS[0]);
    expect(first.status).toBe(200);

    const duplicate = await answer(debateId, started.turn.id, CONTRIBUTIONS[0]);
    expect(duplicate.status).toBe(200);
    const body = (await duplicate.json()) as { replayed: boolean; completedTurn: Row };
    expect(body.replayed).toBe(true);
    expect(body.completedTurn.user_message).toBe(CONTRIBUTIONS[0]);
    expect(h.state.turns.filter((t) => t.user_message === CONTRIBUTIONS[0])).toHaveLength(1);

    // A different text for the same already-committed round is a stale conflict.
    const conflict = await answer(debateId, started.turn.id, "A completely different answer to this same round.");
    expect(conflict.status).toBe(409);
    expect((await conflict.json() as { code: string }).code).toBe("stale_turn");
  });

  it("M3 rejects turns on a closed round and reloads the persisted result unchanged", async () => {
    const started = await start();
    const debateId = started.debate.id;
    let turnId = started.turn.id;
    for (let round = 1; round <= 3; round++) {
      const res = await answer(debateId, turnId, CONTRIBUTIONS[round - 1]);
      const body = (await res.json()) as { nextTurn: Row | null };
      if (body.nextTurn) turnId = String(body.nextTurn.id);
    }
    const firstResult = await completeRound(debateId);
    expect(h.state.debates[0].status).toBe("completed");

    // Reload: finish replays exactly what was persisted.
    const reload = await finishRound(jsonRequest({}, `/api/solo/${debateId}/finish`), {
      params: Promise.resolve({ debateId }),
    });
    expect(reload.status).toBe(200);
    expect(await reload.json()).toEqual(firstResult);

    // Closed round: no further contribution is accepted.
    const late = await answer(debateId, turnId, "One more point after the debate ended.");
    expect(late.status).toBe(409);
    expect((await late.json() as { error: string }).error).toMatch(/completed/i);
    expect(h.state.summaryCalls).toBe(1);
  });

  it("M4 keeps the round anchored to its UTC day when the clock rolls over", async () => {
    const started = await start();
    const debateId = started.debate.id;
    let turnId = started.turn.id;
    for (let round = 1; round <= 3; round++) {
      const res = await answer(debateId, turnId, CONTRIBUTIONS[round - 1]);
      const body = (await res.json()) as { nextTurn: Row | null };
      if (body.nextTurn) turnId = String(body.nextTurn.id);
    }

    // The debate was anchored at 23:50 UTC on DAY_1; the next day's topic now
    // exists. Crossing 00:00 UTC must not swap the prompt of this round.
    expect(TOPIC_2.topic_date).toBe(DAY_2);
    expect(TOPIC_1.topic_date).toBe(DAY_1);
    h.state.now = "2026-12-01T00:05:00.000Z";
    vi.setSystemTime(new Date(h.state.now));
    expect(new Date().toISOString().slice(0, 10)).toBe(DAY_2);

    const result = await completeRound(debateId);
    expect(h.state.summaryInputs[0].topicTitle).toBe(TOPIC_1.title);
    expect(result.summary.overallFeedback).toContain(TOPIC_1.title);
    expect(result.summary.overallFeedback).not.toContain(TOPIC_2.title);
    expect(h.state.debates[0].topic_id).toBe(TOPIC_1.id);

    const reload = await finishRound(jsonRequest({}, `/api/solo/${debateId}/finish`), {
      params: Promise.resolve({ debateId }),
    });
    expect(await reload.json()).toEqual(result);
  });
});
