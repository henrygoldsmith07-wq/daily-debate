"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import MessageComposer, { type ComposerSubmitData } from "./MessageComposer";
import { VerdictExplainPanel } from "./ArgGraphView";
import { framePvpOutcome } from "@/lib/pvpOutcomeFraming";
import type { PvpMatch, PvpTurn, PvpVerdict } from "@/lib/types";
import ClaimsPanel from "./ClaimsPanel";
import PublishToggle from "./PublishToggle";
import { PVP_TURN_WARNING_SECONDS, formatClock, turnExpired, turnMsLeft } from "@/lib/pvpTurnClock";
import { allowsCompetitiveClaims, type SurfaceValidation } from "@/lib/judgeValidation";

export default function PvpRoom({
  match: initialMatch,
  topic,
  initialTurns,
  currentUserId,
  playerAName,
  playerBName,
  pvpValidation,
}: {
  match: PvpMatch;
  topic: { title: string; prompt: string };
  initialTurns: PvpTurn[];
  currentUserId: string;
  playerAName: string;
  playerBName: string;
  /**
   * Judge-validation state for the verdict surface, computed server-side from
   * the published benchmark artifact. Null only when the artifact could not
   * be read at all — which is `unknown`, never a pass.
   */
  pvpValidation: SurfaceValidation | null;
}) {
  const [match, setMatch] = useState(initialMatch);
  const [turns, setTurns] = useState(initialTurns);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [nowTs, setNowTs] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pinnedToBottom = useRef(true);

  useEffect(() => {
    // Follow new messages only while the reader is already near the bottom.
    if (scrollRef.current && pinnedToBottom.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [turns.length, sending]);

  // The turn clock ticks for both players while the match is live: the same
  // server stamp (turn_started_at) drives both rooms and the server's checks.
  const matchActive = match.status === "active";
  useEffect(() => {
    if (!matchActive) return;
    // Async so the lint no-sync-setState-in-effect rule stays satisfied.
    const tick = () => setNowTs(Date.now());
    const initial = setTimeout(tick, 0);
    const timer = setInterval(tick, 1_000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [matchActive]);

  const msLeft = nowTs === null ? null : turnMsLeft(match.turn_started_at, nowTs);
  const clockExpired = nowTs !== null && turnExpired(match.turn_started_at, nowTs);
  const canClaimForfeit =
    match.status === "active" &&
    match.current_turn_player !== null &&
    match.current_turn_player !== currentUserId &&
    clockExpired;

  // Both players' speeches are the artifact this room exists to produce, so
  // they share the solo room's quoted-material treatment. The opponent's
  // latest speech is the one to answer next, so it alone steps forward.
  const latestOpponentIndex = (() => {
    let latest = -1;
    turns.forEach((turn, index) => {
      if (turn.player_id !== currentUserId) latest = index;
    });
    return latest;
  })();

  async function claimForfeit() {
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/pvp/${match.id}/forfeit`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to claim forfeit.");
      setMatch((prev) => ({ ...prev, status: "completed", winner_id: currentUserId, judge_verdict: data.verdict as PvpVerdict }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to claim forfeit.");
    } finally {
      setSending(false);
    }
  }

  // Full-state reconciliation: merges match + turns from the server so a
  // reconnecting client (or one that slept through events) resyncs exactly.
  useEffect(() => {
    let cancelled = false;
    async function reconcile() {
      try {
        const res = await fetch(`/api/pvp/${initialMatch.id}`, { cache: "no-store" });
        if (!res.ok) {
          setReconnecting(true);
          return;
        }
        const data = await res.json();
        if (cancelled) return;
        setMatch(data.match);
        setTurns(data.turns);
        setReconnecting(false);
      } catch {
        if (!cancelled) setReconnecting(true);
      }
    }

    function onVisible() {
      if (document.visibilityState === "visible") void reconcile();
    }
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    const poll = setInterval(() => void reconcile(), 3000);
    return () => {
      cancelled = true;
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [initialMatch.id]);

  const verdict = match.judge_verdict;
  const isPlayerA = currentUserId === match.player_a;
  const mySide = isPlayerA ? match.player_a_side : match.player_a_side === "for" ? "against" : "for";
  const myTurn = match.status === "active" && match.current_turn_player === currentUserId;
  const nameFor = (playerId: string) => (playerId === match.player_a ? playerAName : playerBName);
  // Whether this match's judge is cleared to present result/win framing.
  // `null` (unreadable artifact) is `unknown`, which is explicitly NOT a pass,
  // so an unreadable benchmark can never unlock competitive claims.
  const competitiveClaimsAllowed = pvpValidation !== null && allowsCompetitiveClaims(pvpValidation);
  // The headlined outcome and its attribution. A forfeit is a recorded
  // structural outcome (insufficient_evidence verdict), never a judgement.
  const outcome = framePvpOutcome({
    winnerId: match.winner_id,
    currentUserId,
    nameFor,
    competitiveClaimsAllowed,
    isForfeit: verdict?.scoreStatus === "insufficient_evidence" && verdict.isTie !== true,
    isTie: verdict?.isTie === true,
  });

  async function submitTurn(submitData: ComposerSubmitData) {
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/pvp/${match.id}/turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: submitData.message, inputMode: submitData.inputMode }),
      });
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.error || "Failed to submit response.");
      setTurns((prev) => (prev.some((t) => t.id === resData.turn.id) ? prev : [...prev, resData.turn]));
      if (resData.matchComplete) {
        setMatch((prev) => ({ ...prev, status: "completed", judge_verdict: resData.verdict }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit response.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div>
        {/* The document's only heading: AppShell provides none, so this was
            previously a <p> and left the match screen with no h1. */}
        <h1 className="text-lg font-semibold tracking-tight text-ink">{topic.title}</h1>
        <p className="text-sm text-ink3">{topic.prompt}</p>
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-ink3">
          You&apos;re arguing <span className="text-[var(--foreground)]">{mySide}</span> as {isPlayerA ? "Player A" : "Player B"}
        </p>
        {match.status === "active" && (
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              myTurn ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "bg-surface-2 text-ink3"
            }`}
            data-testid="turn-clock"
          >
            {/* Only the turn label is a live region (it changes once per turn).
                The clock ticks every second; role="timer" has aria-live="off",
                so it never re-announces the whole message each second. */}
            <span role="status">{myTurn ? "Your turn" : "Opponent's turn"}</span>
            {msLeft !== null && (
              <span
                role="timer"
                className={`ml-2 tabular ${msLeft <= PVP_TURN_WARNING_SECONDS * 1000 ? "font-semibold text-[var(--bad)]" : ""}`}
                aria-label={`${formatClock(msLeft)} left on the turn clock`}
              >
                {formatClock(msLeft)}
              </span>
            )}
          </span>
        )}
      </div>
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={match.round_limit}
        aria-valuenow={Math.max(0, Math.min(match.current_round - 1, match.round_limit))}
        aria-label={`Round ${match.current_round} of ${match.round_limit}`}
      >
        <div
          className="h-full rounded-full bg-[var(--accent)] transition-all"
          style={{ width: `${Math.min(100, ((match.current_round - 1) / Math.max(1, match.round_limit)) * 100)}%` }}
        />
      </div>
      <div className="flex items-center justify-end">
        <p className="tabular text-xs text-ink3">
          Round {match.current_round}/{match.round_limit}
        </p>
      </div>

      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          pinnedToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="surface-card flex flex-1 flex-col gap-3 overflow-y-auto p-4"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
      >
        {turns.map((turn, index) => {
          const mine = turn.player_id === currentUserId;
          const isLatestOpponent = !mine && index === latestOpponentIndex;
          return (
            <div key={turn.id} className={`flex max-w-[85%] flex-col gap-1 ${mine ? "ml-auto items-end" : ""}`}>
              <p className="text-xs text-ink3">
                {nameFor(turn.player_id)} · round {turn.round_number}
              </p>
              <div
                className={mine
                  ? "room-quote room-quote-learner"
                  : `room-quote room-quote-ai${isLatestOpponent ? " room-quote-ai-latest" : ""}`}
              >
                {turn.message}
              </div>
            </div>
          );
        })}
      </div>

      {error && <p className="text-sm text-[var(--bad)]" role="alert">{error}</p>}

      {reconnecting && match.status === "active" && (
        <p className="text-center text-xs text-ink3" role="status">
          Connection lost — reconnecting…
        </p>
      )}

      {match.status === "active" ? (
        myTurn ? (
          msLeft === 0 && clockExpired ? (
            <p className="text-center text-sm text-[var(--bad)]" role="status">
              Your turn clock ran out. Your opponent can now claim the match.
            </p>
          ) : (
            <MessageComposer onSubmit={submitTurn} disabled={sending} />
          )
        ) : (
          <div className="flex flex-col items-center gap-2">
            <p className="text-center text-sm text-ink3">Waiting for your opponent…</p>

            {canClaimForfeit && (
              <button
                type="button"
                onClick={claimForfeit}
                disabled={sending}
                className="btn btn-ghost px-4 py-1.5 text-xs text-[var(--bad)] disabled:opacity-40"
              >
                Their turn clock ran out — claim the match
              </button>
            )}
          </div>
        )
      ) : (
        <div className="flex flex-col gap-4">
          <div className="surface-card flex flex-col gap-3 p-6">
            {/* Coaching headline: what you did well, then the result */}
            {verdict?.observableAssessment && (() => {
              const feats = verdict.observableAssessment.features;
              const side = isPlayerA ? "a" : "b";
              const myFeatures = feats[side as keyof typeof feats];
              const rbCoverage = myFeatures?.rebuttalCoverage;
              const rbValue = rbCoverage && typeof rbCoverage === "object" && "value" in rbCoverage ? (rbCoverage as { value: number }).value : null;
              const claims = myFeatures?.claimsDirectlySupported;
              const claimValue = claims && typeof claims === "object" && "value" in claims ? (claims as { value: number }).value : null;
              return (
                <div>
                  <p className="text-xs uppercase tracking-wide text-[var(--accent)]">Your performance</p>
                  <ul className="mt-2 space-y-1 text-sm">
                    {rbValue !== null && (
                      <li>You addressed {Math.round(rbValue * 100)}% of opposing claims</li>
                    )}
                    {claimValue != null && claimValue > 0 && (
                      <li>{claimValue} claim{claimValue === 1 ? "" : "s"} directly supported with evidence</li>
                    )}
                  </ul>
                </div>
              );
            })()}
            <div className="flex items-baseline gap-3">
              <h2 className="text-lg font-semibold">{outcome.headline}</h2>
              {verdict && verdict.scoreStatus !== "insufficient_evidence" && (
                <span className="tabular text-sm text-ink3">
                  {verdict.playerAScore}–{verdict.playerBScore}
                </span>
              )}
            </div>

            {/* Honest outcome framing.
                *
                "You won" asserts a real competitive result. The judge that
                scores PvP has NOT cleared the validation gates (see
                docs/latest-judge-benchmark.json and config/judge-gates.json),
                so an outcome here is the judge's reading of one debate, not a
                win. The decision lives in pvpOutcomeFraming.ts so the wording
                contract is pinned by tests; this screen only renders it. */}
            {outcome.attribution && <p className="text-sm text-ink2">{outcome.attribution}</p>}
            {!competitiveClaimsAllowed && (
              <p className="rounded-lg border border-[var(--rule)] bg-surface-2 px-3 py-2 text-xs leading-5 text-ink3" data-testid="pvp-claims-withheld">
                {pvpValidation?.claim ??
                  "Competitive framing is withheld: no judge currently clears the validation gates, so this outcome is practice feedback rather than a result."}
                {pvpValidation?.reason && ` ${pvpValidation.reason}`}
              </p>
            )}

            {/* The result quotes the words it is about: each side's final
                speech, in the room's own quoted-material treatment, so the
                verdict reads against what was actually argued. */}
            {(() => {
              const mine = [...turns].reverse().find((t) => t.player_id === currentUserId);
              const theirs = [...turns].reverse().find((t) => t.player_id !== currentUserId);
              if (!mine && !theirs) return null;
              return (
                <div className="flex flex-col gap-3" data-testid="pvp-closing-lines">
                  {mine && (
                    <div>
                      <p className="text-xs text-ink3">Your closing line</p>
                      <div className="room-quote room-quote-learner mt-1" data-testid="pvp-my-closing-line">{mine.message}</div>
                    </div>
                  )}
                  {theirs && (
                    <div>
                      <p className="text-xs text-ink3">{nameFor(theirs.player_id)}&apos;s closing line</p>
                      <blockquote className="room-quote room-quote-ai mt-1" data-testid="pvp-opponent-closing-line">{theirs.message}</blockquote>
                    </div>
                  )}
                </div>
              );
            })()}

            {!verdict && <p className="text-sm text-ink3">Awaiting judge verdict…</p>}
            <div className="flex gap-3 pt-2">
              <Link href="/pvp" className="btn btn-primary px-4 py-2 text-sm">Find another match</Link>
              <Link href="/leaderboard" className="btn btn-ghost px-4 py-2 text-sm">Leaderboard</Link>
            </div>
          </div>
          {verdict && <VerdictExplainPanel verdict={verdict} playerAName={playerAName} playerBName={playerBName} competitiveClaimsAllowed={competitiveClaimsAllowed} />}
          <ClaimsPanel
            sources={turns.map((turn) => ({
              speaker: turn.player_id === currentUserId ? "You" : nameFor(turn.player_id),
              side: (turn.player_id === match.player_a ? match.player_a_side : match.player_a_side === "for" ? "against" : "for") as "for" | "against",
              round: turn.round_number,
              text: turn.message,
            }))}
          />
          <PublishToggle
            kind="pvp"
            id={match.id}
            initialPublished={(isPlayerA ? match.player_a_publish : match.player_b_publish) === true}
            opponentConsent={(isPlayerA ? match.player_b_publish : match.player_a_publish) ?? null}
          />
        </div>
      )}
    </div>
  );
}
