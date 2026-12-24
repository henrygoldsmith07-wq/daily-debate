import { randomUUID } from "node:crypto";
import { after, NextResponse } from "next/server";
import { createClient } from "@/lib/backend/server";
import { checkRateLimit, checkRateLimitKey } from "@/lib/rateLimit";
import { debateTurn, debateTurnStream, type ServedBy } from "@/lib/openrouter";
import { recordStreamLatency, type AiCallTelemetry } from "@/lib/aiTelemetry";
import { encodeSseEvent } from "@/lib/sse";
import { isSpendCapError, retryAfterSecondsToReset } from "@/lib/spendCap";
import { assessTurn } from "@/lib/observableAssessment";
import { isSuspiciousLength, moderateContent, repeatScore } from "@/lib/moderation";
import {
  type InputMode,
  type SoloDebateTurn,
  type TurnScores,
  type TurnTrainingMeta,
} from "@/lib/types";
import { resolveDebateFormat, roundCapFor } from "@/lib/sprint";
import { resolveDifficulty, resolvePersona, turnDirective } from "@/lib/opponentPersona";
import { liveCoachingForTurn } from "@/lib/liveCoaching";
import { repairKindToDimension } from "@/lib/repairRetest";
import { checkModeConstraints, isDebateModeId, resolveMode, type DebateModeId } from "@/lib/debateModes";
import { analyseSpeechTurn, parseTurnTiming, scoreSpeechQuality } from "@/lib/speechAnalysis";
import {
  classifyArgumentBatchDetailed,
  recordRoutingTelemetry,
  routeClassifiedArguments,
  routingSummary,
} from "@/lib/argumentRouting";
import type { ArgumentRoute } from "@/lib/argumentTaxonomy";

interface StagedSubmission {
  userMessage: string;
  inputMode: InputMode;
  scores: TurnScores;
  turnScore: number;
  assessment: unknown;
  trainingMeta: TurnTrainingMeta;
  modeId: DebateModeId;
  submittedAt: string | null;
}

interface ClaimSubmissionResult {
  claimed?: boolean;
  reason?: string;
  resumed?: boolean;
  elapsedSeconds?: number | null;
  staged?: Partial<StagedSubmission>;
}

interface FinalizeSubmissionResult {
  saved?: boolean;
  reason?: string;
  completedTurn?: SoloDebateTurn | null;
  nextTurn?: SoloDebateTurn | null;
}

function stagedResponsePayload(staged: Partial<StagedSubmission> | undefined) {
  return {
    submissionSaved: true,
    stagedMessage: typeof staged?.userMessage === "string" ? staged.userMessage : undefined,
    stagedMode: isDebateModeId(staged?.modeId) ? staged.modeId : undefined,
    trainingMeta: staged?.trainingMeta && typeof staged.trainingMeta === "object"
      ? staged.trainingMeta
      : undefined,
  };
}

type RouteContext = { params: Promise<{ debateId: string }> };

/**
 * Streaming hooks for one turn. Present only when the client asked for
 * `text/event-stream`; every validation, claim, persistence and error path is
 * identical either way — streaming only adds what the learner sees while the
 * opponent reply is generated.
 */
interface TurnStreamHooks {
  /** The submission is durably staged and opponent generation is starting. */
  onGenerationStart: () => void;
  onDelta: (text: string) => void;
  onReset: () => void;
  onServedBy: (servedBy: ServedBy) => void;
}

export async function POST(request: Request, context: RouteContext) {
  const accept = request.headers.get("accept") ?? "";
  if (!accept.includes("text/event-stream")) return handleTurn(request, context, null);
  return streamTurn(request, context);
}

/**
 * Event-stream variant of the turn route.
 *
 * Everything that can fail BEFORE the response is staged (auth, rate limits,
 * validation, stale turns, claim conflicts) and every turn that needs no
 * generation (the final round, a lost-response replay) still answers as plain
 * JSON with its normal status — the stream only opens once the claim holds
 * and the opponent is being generated. The stream then carries:
 *
 *   event: start   — the response is saved; generation has begun
 *   event: delta   — { text } the next piece of the opponent reply
 *   event: reset   — discard shown text (a provider failed mid-reply and the
 *                    chain is trying the next one)
 *   event: result  — { status, body } exactly what the JSON route would have
 *                    answered, sent after the turn is persisted (or after the
 *                    normal retryable "response saved" failure)
 *
 * A client that disconnects does not cancel generation: the turn still
 * persists, and the client's retry replays the committed round.
 */
async function streamTurn(request: Request, context: RouteContext): Promise<Response> {
  const startedAt = Date.now();
  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  let closed = false;
  const backlog: string[] = [];
  let firstTokenAt: number | null = null;
  let servedBy: ServedBy | null = null;

  const send = (event: string, data: unknown) => sendFrame(encodeSseEvent(event, data));
  const sendFrame = (frame: string) => {
    if (closed) return;
    if (!controller) {
      backlog.push(frame);
      return;
    }
    try {
      controller.enqueue(encoder.encode(frame));
    } catch {
      closed = true; // client went away; generation and persistence continue
    }
  };

  let markStarted!: () => void;
  const started = new Promise<"stream">((resolve) => {
    markStarted = () => resolve("stream");
  });

  const core = handleTurn(request, context, {
    onGenerationStart: () => {
      send("start", {});
      markStarted();
    },
    onDelta: (text) => {
      if (!text) return;
      firstTokenAt ??= Date.now();
      send("delta", { text });
    },
    onReset: () => send("reset", {}),
    onServedBy: (value) => {
      servedBy = value;
    },
  });

  const first = await Promise.race([core.then((response) => ({ response })), started]);
  if (first !== "stream") return first.response;

  // Keep the invocation alive until the turn is persisted even if the learner
  // navigates away and the platform sees the response stream cancelled.
  try {
    after(async () => {
      await core.catch(() => undefined);
    });
  } catch {
    // Outside a Next.js request scope (unit tests): nothing to extend.
  }

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
      for (const frame of backlog.splice(0)) c.enqueue(encoder.encode(frame));
      // Comment frames keep idle proxies and the client's stall timer from
      // treating a slow first token (provider failover) as a dead stream.
      const keepAlive = setInterval(() => sendFrame(": keep-alive\n\n"), 10_000);
      void (async () => {
        let status = 500;
        let body: unknown = { error: "Your response is saved, but the round could not advance. Retry to continue from the saved response.", submissionSaved: true };
        try {
          const response = await core;
          status = response.status;
          body = await response.json();
        } catch (error) {
          console.error("Streamed solo turn failed:", error);
        }
        clearInterval(keepAlive);
        send("result", { status, body });
        const served = servedBy as ServedBy | null;
        recordStreamLatency({
          firstTokenMs: firstTokenAt === null ? null : firstTokenAt - startedAt,
          totalMs: Date.now() - startedAt,
          outcome: status >= 200 && status < 300 ? "ok" : "error",
          ...(served && served.provider !== "e2e-mock"
            ? { provider: served.provider as AiCallTelemetry["provider"], model: served.model }
            : served
              ? { model: served.model }
              : {}),
        });
        if (!closed) {
          closed = true;
          try {
            c.close();
          } catch {
            // already closed by the client
          }
        }
      })();
    },
    cancel() {
      closed = true;
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

async function handleTurn(request: Request, { params }: RouteContext, stream: TurnStreamHooks | null) {
  const { debateId } = await params;
  const db = await createClient();
  // The IP ceiling and the session read are independent: one round-trip
  // instead of two before the opponent can start. Authenticated users get
  // their own tighter bucket below so people sharing school/home/work NATs
  // do not throttle each other.
  const [ipLimited, { data: { user } }] = await Promise.all([
    checkRateLimit(request, { name: "solo-turn-ip", limit: 120, windowMs: 60_000, failClosed: true }),
    db.auth.getUser(),
  ]);
  if (ipLimited) return ipLimited;
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // The per-user ceiling and the debate read are independent: one round-trip.
  const [userLimit, { data: debate, error: debateError }] = await Promise.all([
    checkRateLimitKey(user.id, { name: "solo-turn-user", limit: 30, windowMs: 60_000, failClosed: true }),
    db
      .from("solo_debates")
      .select("*")
      .eq("id", debateId)
      .eq("user_id", user.id)
      .single(),
  ]);
  if (!userLimit.ok) {
    return NextResponse.json(
      { error: "Too many turn submissions. Please wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(userLimit.retryAfterSeconds), "Cache-Control": "no-store" } },
    );
  }

  const body = await request.json().catch(() => null);
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  const expectedTurnId = typeof body?.expectedTurnId === "string" ? body.expectedTurnId : "";
  const inputMode: InputMode = body?.inputMode === "voice" ? "voice" : "text";
  const modeId = body?.modeId === undefined || body?.modeId === null || body?.modeId === ""
    ? "text"
    : isDebateModeId(body.modeId)
      ? body.modeId
      : null;
  if (!modeId) return NextResponse.json({ error: "Unknown debate mode." }, { status: 400 });
  const mode = resolveMode(modeId);
  const clientElapsedSeconds = typeof body?.elapsedSeconds === "number" && Number.isFinite(body.elapsedSeconds)
    ? Math.max(0, Math.min(60 * 60, Math.round(body.elapsedSeconds)))
    : null;
  const speechTiming = inputMode === "voice" ? parseTurnTiming(body?.timing) : null;

  if (!message) return NextResponse.json({ error: "message is required." }, { status: 400 });
  if (!expectedTurnId) {
    return NextResponse.json({ error: "expectedTurnId is required." }, { status: 400 });
  }
  if (isSuspiciousLength(message)) {
    return NextResponse.json({ error: "Response is too long. Keep it under 6,000 characters." }, { status: 400 });
  }

  const mod = moderateContent(message);
  if (mod.blocked) {
    return NextResponse.json(
      { error: `Message blocked: ${mod.flags.map((f) => f.note).join(" ")}`, moderation: mod.flags },
      { status: 400 },
    );
  }

  if (debateError || !debate) return NextResponse.json({ error: "Debate not found." }, { status: 404 });
  if (debate.status !== "active") return NextResponse.json({ error: "Debate already completed." }, { status: 409 });

  // Topic and turns are independent reads: one round-trip instead of two.
  const [{ data: topic, error: topicError }, { data: turns, error: turnsError }] = await Promise.all([
    db
      .from("daily_topics")
      .select("*")
      .eq("id", debate.topic_id)
      .single(),
    db
      .from("solo_debate_turns")
      .select("*")
      .eq("debate_id", debateId)
      .order("round_number", { ascending: true }),
  ]);
  if (topicError || !topic) return NextResponse.json({ error: "Topic not found." }, { status: 404 });
  if (turnsError || !turns || turns.length === 0) {
    return NextResponse.json({ error: "Debate has no turns." }, { status: 500 });
  }

  const debateFormat = resolveDebateFormat(debate.format);
  const roundCap = roundCapFor(debateFormat);
  const expectedTurn = turns.find((turn) => turn.id === expectedTurnId) ?? null;
  const pendingTurn = turns[turns.length - 1];

  // Lost-response retry: if this exact answer already committed for the exact
  // turn the client intended, replay the committed state instead of returning
  // a generic conflict or attaching the draft to a newer round.
  if (expectedTurn?.user_message) {
    if (expectedTurn.user_message === message) {
      const nextTurn =
        turns.find((turn) => turn.round_number === expectedTurn.round_number + 1) ?? null;
      return NextResponse.json({
        completedTurn: expectedTurn,
        nextTurn,
        roundCount: debate.round_count,
        debateComplete: expectedTurn.round_number >= roundCap,
        replayed: true,
      });
    }
    return NextResponse.json(
      {
        error: "This round was already answered in another tab. Refresh before continuing.",
        code: "stale_turn",
        currentTurnId: pendingTurn?.id ?? null,
      },
      { status: 409 },
    );
  }

  if (!expectedTurn || !pendingTurn || pendingTurn.id !== expectedTurnId) {
    return NextResponse.json(
      {
        error: "This debate advanced in another tab. Your draft was not submitted; refresh before continuing.",
        code: "stale_turn",
        currentTurnId: pendingTurn?.id ?? null,
      },
      { status: 409 },
    );
  }

  if (pendingTurn.user_message) {
    return NextResponse.json({ error: "Latest round already answered.", code: "stale_turn" }, { status: 409 });
  }

  const isFinalRound = pendingTurn.round_number >= roundCap;

  // Adversary controls: how the AI attacks (persona) and how hard (difficulty),
  // composed with the format's turn-style directive. Legacy rows predate these
  // columns, so resolve* normalises anything missing to the legacy pairing.
  const directive = turnDirective(
    resolvePersona(debate.persona),
    resolveDifficulty(debate.difficulty),
    debateFormat,
    isFinalRound,
  );

  const answered = turns.filter((turn) => turn.user_message);
  const prevUserMessage = answered[answered.length - 1]?.user_message ?? null;
  if (prevUserMessage && repeatScore([prevUserMessage, message]) === 1) {
    return NextResponse.json({ error: "That response repeats your previous turn — make a new argument." }, { status: 400 });
  }

  // Everything below this point that can be computed locally is prepared
  // before the submission claim. No external provider is called until the
  // user's response is durably staged.
  const observable = assessTurn({
    userMessage: message,
    opponentMessage: pendingTurn.ai_message,
    round: pendingTurn.round_number,
  });
  const scores = observable.scores;
  const turnScore = observable.turnScore;

  // Real-time coaching: the same deterministic evidence that scores the turn
  // becomes at most two hints for the NEXT round. Advisory only — never
  // persisted as ground truth, never altering scores.
  //
  // During a deliberate retest the hints that cue the skill under test are
  // suppressed: a live hint IS a prompt for the behaviour the retest is
  // supposed to measure unprompted (retestDisclosure.ts). The debate row was
  // loaded with `select("*")`, so the retest assignment is already in memory —
  // no extra query, and the client cannot influence this.
  const retestTargetKind = (debate.coaching as { repairRetest?: { targetKind?: string } } | null | undefined)
    ?.repairRetest?.targetKind;
  const retestDimension = retestTargetKind ? repairKindToDimension(retestTargetKind) : null;
  const liveCoaching = liveCoachingForTurn({
    assessment: observable.assessment,
    round: pendingTurn.round_number,
    userMessage: message,
    suppressDimension: retestDimension,
  });

  const wordCount = message.trim().split(/\s+/).filter(Boolean).length;
  // Timed elapsedSeconds is overwritten inside PostgreSQL using the DB clock.
  // Supplying 0 here avoids inventing a "timing unavailable" warning before
  // the authoritative elapsed value exists.
  const provisionalElapsed = mode.hardTimeLimitSecs === null ? clientElapsedSeconds : 0;
  const modeWarnings = checkModeConstraints(mode, wordCount, provisionalElapsed, inputMode);
  if (inputMode === "voice" && !speechTiming) {
    modeWarnings.push("Speech timing was unavailable, so pace and filler analysis were not recorded.");
  }
  const speechAnalysis = speechTiming
    ? analyseSpeechTurn(message, speechTiming, prevUserMessage ?? undefined)
    : null;
  const speechQuality = speechAnalysis ? scoreSpeechQuality(speechAnalysis) : null;
  const candidateTrainingMeta: TurnTrainingMeta = {
    modeId,
    elapsedSeconds: provisionalElapsed,
    modeWarnings,
    speechTiming,
    speechAnalysis,
    speechQuality,
  };

  const submissionToken = randomUUID();
  const { data: claimData, error: claimError } = await db.rpc("claim_solo_turn_submission", {
    p_debate_id: debateId,
    p_user_id: user.id,
    p_turn_id: pendingTurn.id,
    p_token: submissionToken,
    p_mode: modeId,
    p_require_window: mode.hardTimeLimitSecs !== null,
    p_user_message: message,
    p_input_mode: inputMode,
    p_scores: JSON.stringify(scores),
    p_turn_score: turnScore,
    p_assessment: JSON.stringify(observable.assessment),
    p_training_meta: JSON.stringify(candidateTrainingMeta),
    p_elapsed_seconds: clientElapsedSeconds,
    p_stale_after_seconds: 300,
  });
  if (claimError) {
    console.error("Failed to stage solo submission:", claimError);
    return NextResponse.json({ error: "Failed to save your response. Please retry." }, { status: 500 });
  }

  const claim = (claimData ?? {}) as ClaimSubmissionResult;
  if (!claim.claimed) {
    if (claim.reason === "timing-window-invalid") {
      return NextResponse.json(
        { error: `${mode.label} time limit expired. Switch modes to continue this round.` },
        { status: 422 },
      );
    }
    if (claim.reason === "debate-finalizing") {
      return NextResponse.json(
        { error: "This debate is being finished in another tab. Your response was not submitted.", code: "debate_finalizing" },
        { status: 409 },
      );
    }
    if (claim.reason === "stale-turn") {
      return NextResponse.json(
        { error: "This debate advanced before your response could be claimed. Refresh before continuing.", code: "stale_turn" },
        { status: 409 },
      );
    }
    if (claim.reason === "submission-in-progress") {
      return NextResponse.json(
        {
          error: "Your response is already saved and the opponent reply is being generated.",
          ...stagedResponsePayload(claim.staged),
        },
        { status: 409 },
      );
    }
    if (claim.reason === "submission-already-staged") {
      return NextResponse.json(
        {
          error: "A response is already saved for this round. The saved response has been restored so you can retry opponent generation.",
          ...stagedResponsePayload(claim.staged),
        },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: "Latest round already answered or debate no longer active." }, { status: 409 });
  }

  const staged = claim.staged;
  const effectiveMessage = typeof staged?.userMessage === "string" ? staged.userMessage : message;
  const effectiveModeId = isDebateModeId(staged?.modeId) ? staged.modeId : modeId;
  const effectiveTrainingMeta =
    staged?.trainingMeta && typeof staged.trainingMeta === "object"
      ? staged.trainingMeta as TurnTrainingMeta
      : { ...candidateTrainingMeta, elapsedSeconds: claim.elapsedSeconds ?? candidateTrainingMeta.elapsedSeconds };

  // Releasing must never throw: a transport failure here would otherwise
  // replace the retryable "response saved" answer with a bare 500 and leave
  // the claim held until it expires.
  const releaseClaim = async () => {
    try {
      const { error } = await db.rpc("release_solo_turn_submission", {
        p_debate_id: debateId,
        p_user_id: user.id,
        p_turn_id: pendingTurn.id,
        p_token: submissionToken,
      });
      if (error) console.error("Failed to release solo submission claim:", error);
    } catch (error) {
      console.error("Failed to release solo submission claim:", error);
    }
  };

  let feedback: string | null = null;
  let nextAiMessage: string | null = null;

  if (!isFinalRound) {
    // The response is durably staged: a streaming client can now be told so,
    // and shown the opponent reply as it is generated.
    stream?.onGenerationStart();
    const history = turns.slice(0, -1).flatMap((turn) => [
      { role: "ai" as const, text: turn.ai_message },
      ...(turn.user_message ? [{ role: "user" as const, text: turn.user_message }] : []),
    ]);
    history.push({ role: "ai", text: pendingTurn.ai_message });

    let argumentRoute: ArgumentRoute | undefined;
    try {
      const classified = await classifyArgumentBatchDetailed([effectiveMessage], {
        topicTitle: topic.title,
        topicPrompt: topic.prompt,
        tier: "fast",
      });
      const plan = routeClassifiedArguments(
        [{ id: `solo-${pendingTurn.id}`, text: effectiveMessage, owner: "a", round: pendingTurn.round_number }],
        classified.classifications,
        classified.batchCount,
      );
      recordRoutingTelemetry(routingSummary(plan, 0));
      if (plan.route === "response-generation" || plan.route === "lightweight") argumentRoute = plan.route;
    } catch {
      console.warn("Structural argument routing unavailable; continuing with the normal response path.");
    }

    try {
      const turnParams = {
        topicTitle: topic.title,
        topicPrompt: topic.prompt,
        userSide: debate.side as "for" | "against",
        history,
        latestUserMessage: effectiveMessage,
        argumentRoute,
        directive,
      };
      // Validated inside the provider chain: invalid output fails over. The
      // streamed variant resolves with the same validated object, so what is
      // persisted below does not depend on whether the learner watched it
      // being written.
      let result: Awaited<ReturnType<typeof debateTurn>>;
      if (stream) {
        const streamed = await debateTurnStream(turnParams, { onDelta: stream.onDelta, onReset: stream.onReset });
        stream.onServedBy(streamed.servedBy);
        result = streamed.result;
      } else {
        result = await debateTurn(turnParams);
      }
      feedback = result.feedback;
      nextAiMessage = result.aiMessage;
    } catch (error) {
      console.error("Failed to generate the next debate turn:", error);
      await releaseClaim();
      // Spend-cap exhaustion is an EXPLICIT, retryable state: the response is
      // saved, the round is not advanced, and the client is told exactly why.
      if (isSpendCapError(error)) {
        const retryAfter = retryAfterSecondsToReset();
        return NextResponse.json(
          {
            error: `${error.message} Your response is saved — retry after the daily reset to continue.`,
            code: "spend_cap_reached",
            retryAfterSeconds: retryAfter,
            ...stagedResponsePayload({
              ...staged,
              userMessage: effectiveMessage,
              modeId: effectiveModeId,
              trainingMeta: effectiveTrainingMeta,
            }),
          },
          { status: 503, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" } },
        );
      }
      return NextResponse.json(
        {
          error: "Your response was saved, but the opponent is temporarily unavailable. Retry to continue from the saved response.",
          ...stagedResponsePayload({
            ...staged,
            userMessage: effectiveMessage,
            modeId: effectiveModeId,
            trainingMeta: effectiveTrainingMeta,
          }),
        },
        { status: 502 },
      );
    }
  }

  const nextRoundNumber = isFinalRound ? null : pendingTurn.round_number + 1;
  let finalizeData: unknown = null;
  let finalizeError: unknown = null;
  try {
    const result = await db.rpc("finalize_solo_turn_submission", {
      p_debate_id: debateId,
      p_user_id: user.id,
      p_turn_id: pendingTurn.id,
      p_token: submissionToken,
      p_feedback: feedback,
      p_next_round_number: nextRoundNumber,
      p_next_ai_message: nextAiMessage,
    });
    finalizeData = result.data;
    finalizeError = result.error;
  } catch (error) {
    finalizeError = error;
  }

  if (finalizeError) {
    console.error("Failed to finalize staged solo submission:", finalizeError);
    await releaseClaim();
    return NextResponse.json(
      {
        error: "Your response is saved, but the round could not advance. Retry to continue from the saved response.",
        ...stagedResponsePayload({
          ...staged,
          userMessage: effectiveMessage,
          modeId: effectiveModeId,
          trainingMeta: effectiveTrainingMeta,
        }),
      },
      { status: 500 },
    );
  }

  const finalized = (finalizeData ?? {}) as FinalizeSubmissionResult;
  if (!finalized.saved || !finalized.completedTurn) {
    await releaseClaim();
    return NextResponse.json(
      {
        error: "Your response is saved, but another request took over opponent generation. Retry to load the completed round.",
        ...stagedResponsePayload({
          ...staged,
          userMessage: effectiveMessage,
          modeId: effectiveModeId,
          trainingMeta: effectiveTrainingMeta,
        }),
      },
      { status: 409 },
    );
  }

  return NextResponse.json({
    completedTurn: finalized.completedTurn,
    nextTurn: finalized.nextTurn ?? null,
    roundCount: nextRoundNumber ?? pendingTurn.round_number,
    debateComplete: isFinalRound,
    liveCoaching,
  });
}
