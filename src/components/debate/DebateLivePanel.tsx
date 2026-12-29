"use client";

// The live debate: transcript, response composer and finish action.
//
// Presentation only. All state and network work arrives through `session`
// and `timing`, so this file is about what the user sees and what they can do
// next - never about when something is persisted.

import LadderLevelNote from "./LadderLevelNote";
import AssessmentCriteria from "./AssessmentCriteria";
import { useEffect, useRef, useState } from "react";
import MessageComposer from "../MessageComposer";
import RoundProgress from "../RoundProgress";
import StreamingOpponentReply from "./StreamingOpponentReply";
import { type SoloDebate } from "@/lib/types";
import type { DebateModeId } from "@/lib/debateModes";
import { roundCapFor } from "@/lib/sprint";
import { OPPONENT_PERSONAS } from "@/lib/opponentPersona";
import type { DebateSession } from "./useDebateSession";
import type { ResponseWindow } from "./useResponseWindow";
import UiIcon from "@/components/UiIcon";

export interface DebateLivePanelProps {
  debate: SoloDebate;
  topic: { title: string; prompt: string };
  session: DebateSession;
  timing: ResponseWindow;
  opponentSpeaking: boolean;
  /** Minimum answered rounds required before the debate can be finished. */
  minRounds: number;
  /** The side the opponent is arguing. */
  aiSide: string;
  /** Why this side was assigned; shown before the debate starts. */
  sideReason: string | null;
  canFinish: boolean;
  canFinishWithSaved: boolean;
  error: string | null;
}

export function DebateLivePanel({
  debate,
  topic,
  session,
  timing,
  opponentSpeaking,
  minRounds,
  aiSide,
  sideReason,
  canFinish,
  canFinishWithSaved,
  error,
}: DebateLivePanelProps) {
  const {
    turns,
    pending,
    roundCount,
    status,
    sending,
    finishing,
    preview,
    submitTurn,
    finishDebate,
    liveHints,
    pendingUserMessage,
    streamingReply,
  } = session;
  const { debateMode, modeStartedAt, modeWindowStarting, waitingForModeWindow, chooseMode } = timing;
  const [showAdvancedModes, setShowAdvancedModes] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pinnedToBottom = useRef(true);
  const answeredCount = turns.filter((t) => t.user_message).length;
  // The opponent's latest speech, for the composer's pre-submit draft check.
  const latestOpponentText =
    [...turns].reverse().find((t) => t.ai_message)?.ai_message ?? "";
  // The opponent's latest move is the one the learner must answer, so it
  // alone carries the latest emphasis in the transcript.
  const latestAiIndex = (() => {
    let latest = -1;
    turns.forEach((turn, index) => {
      if (turn.ai_message) latest = index;
    });
    return latest;
  })();
  const submissionSaved = !!pending?.staged_user_message;
  // Adversary controls: show the persona label when a non-default opponent
  // persona is attached to the debate (difficulty changes pressure, not voice).
  const personaLabel =
    debate.persona && debate.persona !== "balanced" ? OPPONENT_PERSONAS[debate.persona]?.label : null;
  // Fixed-length formats cap at their round count (sprint 3, flash 1,
  // cross-examination/socratic 4); full debates cap at 12. Both keep the cap
  // itself playable: the API deliberately creates no round beyond it.
  const composerVisible =
    status === "active" && !pending?.user_message && roundCount <= roundCapFor(debate.format);

  useEffect(() => {
    // Follow new messages only while the reader is already near the bottom;
    // scrolling up to re-read history must not be yanked forward.
    if (scrollRef.current && pinnedToBottom.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [turns, sending, streamingReply, pendingUserMessage]);
  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="room-head">
        <div className="room-round-head">
          <div className="room-round-anchor" aria-hidden="true" key={roundCount}>
            <span className="room-round-num numeral">{String(roundCount).padStart(2, "0")}</span>
            <span className="room-round-cap">/ {String(roundCapFor(debate.format)).padStart(2, "0")}</span>
          </div>
          <div className="room-round-meta">
            <p className="room-round-label" data-testid="round-status">
              Round {roundCount} {roundCount < minRounds && `· ${minRounds - roundCount + 1} to go`}
            </p>
            <RoundProgress answered={answeredCount} />
          </div>
        </div>
        {/* The debate room is the core screen, so it carries the page's h1. */}
        <h1 className="room-title">{topic.title}</h1>
        <p className="room-prompt">{topic.prompt}</p>
        <div className="room-roles">
          <span className="room-role room-role-you">You argue {debate.side}</span>
          <span className="room-role">
            AI argues {aiSide}
            {personaLabel ? ` · ${personaLabel}` : ""}
          </span>
        </div>
      </div>
      {sideReason && (
        <p className="room-note" data-testid="challenge-reason">
          <span className="font-semibold text-ink">Challenge selected: {debate.side === "for" ? "For" : "Against"}.</span>{" "}
          {sideReason}
        </p>
      )}
      <LadderLevelNote level={debate.coaching?.ladderLevel ?? null} />
      {/* Publish the assessment rules in the room, before the first answer.
          This is the same deterministic rubric and format caveat the finished
          result applies; see src/lib/assessmentCriteria.ts. */}
      <AssessmentCriteria format={debate.format} />

      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          pinnedToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="surface-card room-transcript flex flex-1 flex-col gap-4 overflow-y-auto p-4"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
      >
        {turns.map((turn, index) => (
          <div key={turn.id} className="room-turn">
            <p className="room-speaker">{index === latestAiIndex ? "Opponent · answer this move" : "Opponent"}</p>
            <div
              className={`room-quote room-quote-ai max-w-[85%] ${index === latestAiIndex ? "room-quote-ai-latest" : ""}`}
            >
              <span className="sr-only">Opponent: </span>
              {turn.ai_message}
            </div>
            {turn.user_message && (
              <div className="ml-auto flex max-w-[85%] flex-col items-end gap-1">
                <p className="room-speaker room-speaker-you">You</p>
                <div className="room-quote room-quote-learner">
                  <span className="sr-only">You: </span>
                  {turn.user_message}
                </div>
                {turn.training_meta?.modeWarnings?.length ? (
                  <p className="max-w-md text-right text-xs text-ink3">
                    {turn.training_meta.modeWarnings[0]}
                  </p>
                ) : null}
              </div>
            )}
          </div>
        ))}
        {sending && pendingUserMessage && (
          <div className="ml-auto flex max-w-[85%] flex-col items-end gap-1" data-testid="pending-user-message">
            <div className="room-quote room-quote-learner">{pendingUserMessage}</div>
            <p className="text-xs text-ink3">Saved</p>
          </div>
        )}
        {sending && <StreamingOpponentReply text={streamingReply} />}
      </div>

      {error && (
        <p className="text-sm text-[var(--bad)]" role="alert">
          {error}
        </p>
      )}

      {composerVisible && (
        <div className="room-composer flex flex-col gap-2">
          {liveHints.length > 0 && (
            <div className="flex flex-col gap-1.5" data-testid="live-coaching">
              {liveHints.map((hint) => (
                <p
                  key={hint.id}
                  className={`rounded-lg border px-3 py-2 text-xs leading-5 ${
                    hint.severity === "warning"
                      ? "border-amber-500/40 bg-amber-500/10 text-ink2"
                      : "border-[var(--rule)] bg-surface-2 text-ink3"
                  }`}
                >
                  <span className="mr-1.5 font-semibold uppercase tracking-wide text-[var(--accent)]">Coach</span>
                  {hint.message}
                </p>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Debate mode">
            {[
              { id: "text", label: "Text", icon: "text" as const },
              { id: "speech", label: "Speech", icon: "mic" as const },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={opponentSpeaking || modeWindowStarting || submissionSaved}
                onClick={() => void chooseMode(m.id as DebateModeId)}
                aria-pressed={debateMode === m.id}
                className={`btn px-3 py-1.5 text-xs disabled:opacity-40 ${debateMode === m.id ? "border-[var(--accent)] text-[var(--accent)] font-semibold" : "btn-ghost"}`}
              >
                <span className="inline-flex items-center gap-1.5"><UiIcon name={m.icon} />{m.label}</span>
              </button>
            ))}
            <button
              type="button"
              disabled={opponentSpeaking || modeWindowStarting || submissionSaved}
              onClick={() => setShowAdvancedModes((visible) => !visible)}
              aria-expanded={showAdvancedModes}
              aria-controls="advanced-debate-modes"
              className="btn btn-ghost px-3 py-1.5 text-xs disabled:opacity-40"
            >
              {showAdvancedModes ? "Fewer modes" : "More modes"}
            </button>
            {showAdvancedModes && (
              <div id="advanced-debate-modes" className="flex flex-wrap items-center gap-2">
                {[
                  { id: "rapid-rebuttal", label: "Rapid (60s)", icon: "bolt" as const },
                  { id: "prepared-speech", label: "Prepared (5min)", icon: "clipboard" as const },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={opponentSpeaking || modeWindowStarting || submissionSaved}
                    onClick={() => void chooseMode(m.id as DebateModeId)}
                    aria-pressed={debateMode === m.id}
                    className={`btn px-3 py-1.5 text-xs disabled:opacity-40 ${debateMode === m.id ? "border-[var(--accent)] text-[var(--accent)] font-semibold" : "btn-ghost"}`}
                  >
                    <span className="inline-flex items-center gap-1.5"><UiIcon name={m.icon} />{m.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <MessageComposer
            key={`${debateMode}-${pending?.id ?? "none"}-${submissionSaved ? "saved" : "open"}`}
            onSubmit={submitTurn}
            disabled={sending || opponentSpeaking || modeWindowStarting || waitingForModeWindow}
            modeId={debateMode}
            draftKey={`solo:${debate.id}:${pending?.id ?? "open"}`}
            startedAtMs={modeStartedAt}
            initialText={pending?.staged_user_message ?? ""}
            resumeSavedSubmission={submissionSaved}
            draftOpponentText={latestOpponentText}
            draftSuppressKind={debate.coaching?.repairRetest?.targetKind ?? null}
          />
          {submissionSaved ? (
            <p className="text-xs text-ink3" role="status">
              Your response is saved. Send it again to resume opponent generation
              {canFinishWithSaved ? ", or finish now using this saved response" : ""}; the original response deadline no longer applies.
            </p>
          ) : opponentSpeaking ? (
            <p className="text-xs text-ink3" role="status">Opponent is speaking — your response clock starts when they finish.</p>
          ) : modeWindowStarting || waitingForModeWindow ? (
            <p className="text-xs text-ink3" role="status">Preparing the server-timed response window…</p>
          ) : null}
        </div>
      )}

      {status === "active" && !composerVisible && (
        <p className="text-center text-sm text-ink3" data-testid="round-limit-notice">
          Round limit reached — {answeredCount} of {roundCapFor(debate.format)} answered. Finish the debate to get scored.
        </p>
      )}

      {finishing && preview?.weakness && (
        <section className="card p-4 text-sm" role="status" data-testid="finish-preview">
          <p className="text-xs text-ink3">Preview while your full result finishes (unvalidated label, may be refined)</p>
          <p className="mt-1 font-medium">{preview.weakness.headline}</p>
          <p className="mt-1 text-ink3">{preview.weakness.whyItMatters}</p>
          {preview.weakness.repairLabel && <p className="mt-1 text-ink3">Repair to practise next: {preview.weakness.repairLabel}</p>}
        </section>
      )}

      {(canFinish || canFinishWithSaved) && status === "active" && (
        <button
          type="button"
          onClick={() => void finishDebate(submissionSaved)}
          disabled={finishing || sending || (submissionSaved && !canFinishWithSaved)}
          className="btn btn-primary room-finish px-4 py-2 text-sm disabled:opacity-40"
          data-testid="finish-debate"
        >
          {finishing
            ? "Finishing your debate…"
            : submissionSaved
              ? "Finish with saved response"
              : "Finish debate"}
        </button>
      )}
    </div>
  );
}
