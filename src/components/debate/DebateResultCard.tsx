"use client";

// The finished-debate story.
//
// Order follows the product loop rather than a dashboard: the goal outcome,
// then the ONE weakness worth fixing, then the repair affordance, then
// numbers, then delivery detail, then full analysis behind a disclosure.
// The repair panel is mounted last so a repair completed during this visit
// keeps its freshly earned feedback on screen; a replay that was already
// repaired before load starts collapsed.

import { useState, type RefObject } from "react";
import type { SoloDebate } from "@/lib/types";
import Link from "next/link";
import ArgumentRepair, { FixThisNowButton } from "../ArgumentRepair";
import { repairSourceOwner } from "@/lib/argumentRepair";
import { ArgGraphInline, TrackingGrid } from "../ArgGraphView";
import ValidationStatusLine from "../ValidationStatusLine";
import type { DebateSummaryPayload, ReplayView } from "./types";
import type { SurfaceValidation } from "@/lib/judgeValidation";
import { trackEvent } from "@/lib/trackClientEvent";
import { formatLabelFor, type DebateFormat } from "@/lib/sprint";
import type { RecurrenceAlert } from "@/lib/recurrenceAlert";
import { recurrenceAlertNote } from "@/lib/recurrenceAlert";
import { closeCallNote } from "@/lib/resultSnapshot";
import { sourcesForDebate } from "@/lib/debateSources";
import DebateSources from "./DebateSources";
import RoundFlow from "./RoundFlow";
import DownloadRecordButton from "./DownloadRecordButton";
import { debateRecordFilename, debateRecordText } from "@/lib/debateRecord";
import ShareResultButton from "../ShareResultButton";
import { dailyNumber, sharePath, shareText, soloRoundMarks, type ShareCardInput } from "@/lib/shareCard";
import { streakMilestone } from "@/lib/streakMilestone";
import RematchActions from "./RematchActions";
import type { OpponentDifficulty, OpponentPersonaId } from "@/lib/opponentPersona";

export interface DebateResultCardProps {
  view: ReplayView;
  format: DebateFormat;
  debateId: string;
  /** The learner's side, for the shared result card. */
  side?: "for" | "against";
  /** The deliberate retest assignment this debate is serving, if any. */
  repairRetest: NonNullable<SoloDebate["coaching"]>["repairRetest"] | null;
  /**
   * The retest verdict for this debate, computed from behaviour by the
   * canonical detector. Present only once the debate is over — this is the
   * first moment the skill under test is named (retestDisclosure.ts).
   */
  retestOutcome: NonNullable<SoloDebate["coaching"]>["retestOutcome"] | null;
  repairRef: RefObject<HTMLDivElement | null>;
  /** The raw finish payload, present only for a debate finished in this visit. */
  freshResult: DebateSummaryPayload | null;
  /** Whether the server had already recorded a repair before this load. */
  completedRepaired: boolean;
  onRepairSucceeded: () => void;
  /** Judge-output validation for the scores shown in this card. */
  soloValidation?: SurfaceValidation | null;
  /** Judge-output validation for the repair exercise mounted below. */
  repairValidation?: SurfaceValidation | null;
  recurrenceAlert?: RecurrenceAlert | null;
  /** The motion's date (YYYY-MM-DD); a past motion is shared under its own day's number. */
  topicDate?: string | null;
  /** Motion context for a replay, so a returned learner can see what they argued. */
  topicTitle?: string | null;
  topicPrompt?: string | null;
  /** Same-motion rematch on a fresh result (RematchActions). */
  rematch?: { topicId: string; persona: OpponentPersonaId; difficulty: OpponentDifficulty } | null;
}

export function DebateResultCard({
  view,
  format,
  debateId,
  side,
  repairRetest,
  retestOutcome,
  completedRepaired,
  freshResult,
  repairRef,
  onRepairSucceeded,
  soloValidation = null,
  repairValidation = null,
  recurrenceAlert = null,
  rematch = null,
  topicDate = null,
  topicTitle = null,
  topicPrompt = null,
}: DebateResultCardProps) {
  const [showFullAnalysis, setShowFullAnalysis] = useState(false);
  const [feedbackMissed, setFeedbackMissed] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  // Copy the plain-text summary for learners who want to revisit it elsewhere.
  const copyResult = () => {
    if (!freshResult) return;
    if (!navigator.clipboard?.writeText) {
      // Insecure contexts have no clipboard API at all; without this guard the
      // handler throws a TypeError that surfaces as an unhandled rejection.
      setCopyState("failed");
      setTimeout(() => setCopyState("idle"), 3000);
      return;
    }
    const text = [
      `Debate complete - performance ${freshResult.performanceScore}/100 · +${freshResult.totalScore + freshResult.bonusXP} XP`,
      freshResult.summary.overallFeedback,
      "",
      "Strengths:",
      ...freshResult.summary.strengths.map((s) => `• ${s}`),
      "",
      "To improve:",
      ...freshResult.summary.improvements.map((s) => `• ${s}`),
    ].join("\n");
    navigator.clipboard.writeText(text).then(
      () => {
        setCopyState("copied");
        setTimeout(() => setCopyState("idle"), 2000);
      },
      () => {
        setCopyState("failed");
        setTimeout(() => setCopyState("idle"), 3000);
      },
    );
  };

  // Direct route to the repair exercise. The graph stays folded, and the
  // textarea takes focus so the learner can start typing immediately instead of
  // having to find the field after the scroll settles. The panel keeps its
  // textarea disabled while it loads the attempt history, and focus() on a
  // disabled field is silently dropped, so the request retries each frame
  // until the field is enabled (bounded, so a stuck panel cannot loop forever).
  const scrollToRepair = () => {
    requestAnimationFrame(() => {
      repairRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      const startedAt = Date.now();
      const focusWhenReady = () => {
        const textarea = repairRef.current?.querySelector<HTMLTextAreaElement>("textarea");
        if (textarea && !textarea.disabled) {
          textarea.focus({ preventScroll: true });
          return;
        }
        if (Date.now() - startedAt < 3000) requestAnimationFrame(focusWhenReady);
      };
      focusWhenReady();
    });
  };
    const snapshot = view.snapshot;
    const weakness = snapshot?.weakness ?? null;
    const highlight = snapshot?.highlight ?? null;
    const summary = view.summary;
    const trainingSummary = view.trainingSummary;
    const sources = sourcesForDebate(view.argGraph ?? null);

    return (
      <div className="flex flex-col gap-5">
        <div className="surface-card flex flex-col gap-4 p-6" data-testid="result-card">
          {/* The result screen's h1. Previously this whole screen opened with a
              <p> and used <h2> below, so the page had no h1 — same WCAG gap as
              the live room, on the screen a learner returns to most often. */}
          <h1 className="text-xl font-semibold tracking-tight">
            {view.fresh ? "Debate complete" : "Debate replay"}
            <span className="ml-2 text-sm font-normal text-ink3">{formatLabelFor(format)}</span>
          </h1>
          <p className="-mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
            {view.fresh ? "Finished just now" : "Past debate"}
          </p>
          {/* A replay is a record of a specific motion. Kialo's saved
              discussions keep their thesis visible when reopened; without
              this, a learner returning days later had to infer the motion
              from the transcript or open the full analysis. */}
          {(topicTitle || topicPrompt) && (
            <div className="rounded-lg border border-[var(--rule)] bg-surface-2 px-3 py-2" data-testid="replay-motion">
              {topicTitle && <p className="text-sm font-medium text-ink">{topicTitle}</p>}
              {topicPrompt && <p className="mt-0.5 text-xs leading-5 text-ink3">{topicPrompt}</p>}
            </div>
          )}

          {/* Duolingo's streak celebration, only on the finish that reached it. */}
          {(() => {
            const milestone = view.fresh ? streakMilestone(freshResult?.streak) : null;
            return milestone ? (
              <div
                className="rounded-lg border border-[var(--speak)]/40 bg-surface-2 px-3 py-2 text-sm"
                role="status"
                data-testid="streak-milestone"
              >
                <span className="font-semibold">{milestone.title}</span>
                <span className="text-ink3"> · {milestone.detail}</span>
              </div>
            ) : null;
          })()}

          {/* Today's focus outcome — the goal the learner was actually given.
              It is NOT the retest verdict: since the disclosure policy, the
              visible goal is a different skill from the one under silent test. */}
          {snapshot?.goalOutcome?.detail && (
            <div
              className="rounded-lg border border-[var(--rule)] bg-surface-2 px-3 py-2 text-sm text-ink2"
              data-testid="goal-outcome"
            >
              {snapshot.goalOutcome.demonstrated === true && <span className="mr-1 text-[var(--success)]">✓</span>}
              {snapshot.goalOutcome.demonstrated === false && <span className="mr-1 text-[var(--review)]">→</span>}
              {snapshot.goalOutcome.detail}
              {snapshot.goalOutcome.provenance && (
                <span className="mt-1 block text-xs text-ink3" data-testid="goal-provenance">
                  {snapshot.goalOutcome.provenance}
                </span>
              )}
            </div>
          )}
          {/* The deliberate retest verdict — REVEALED, not signposted. This is
              the first moment the skill under test is named, and the verdict
              comes from the canonical behaviour detector, not from compliance
              with the goal line. */}
          {repairRetest && (
            <div
              className="rounded-lg border border-[var(--rule)] bg-surface-2 px-3 py-2 text-sm text-ink2"
              data-testid="repair-retest-outcome"
            >
              <span className="mr-1 font-semibold text-[var(--accent)]">Repair retest ·</span>
              {retestOutcome ? (
                <>
                  {retestOutcome.outcome === "skill-observed" && (
                    <span className="mr-1 text-[var(--success)]">✓</span>
                  )}
                  {retestOutcome.outcome === "skill-not-observed" && (
                    <span className="mr-1 text-[var(--review)]">→</span>
                  )}
                  <span className="font-semibold">{retestOutcome.skillLabel}</span> — {retestOutcome.detail}
                  {retestOutcome.comparison && (
                    <dl className="mt-2 space-y-1 text-xs" data-testid="repair-retest-comparison">
                      <div>
                        <dt className="font-semibold text-ink3">Your original line</dt>
                        {/* The learner's before/after are the artifact this
                            verdict is about: quoted in the house serif like
                            every other surface sets debate moves. */}
                        <dd className="room-quote">&ldquo;{retestOutcome.comparison.before}&rdquo;</dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-ink3">Your repair</dt>
                        <dd className="room-quote">&ldquo;{retestOutcome.comparison.after}&rdquo;</dd>
                      </div>
                      {retestOutcome.comparison.reusedPhrases?.length ? (
                        <div data-testid="repair-phrase-reuse">
                          <dt className="font-semibold text-ink3">Repair wording you used again (unvalidated)</dt>
                          <dd className="room-quote">
                            {retestOutcome.comparison.reusedPhrases.map((p) => `\u201c${p}\u201d`).join(", ")}
                          </dd>
                        </div>
                      ) : null}
                      {retestOutcome.comparison.evidence ? (
                        <div data-testid="retest-turn-evidence">
                          <dt className="font-semibold text-ink3">Turn-level check (unvalidated, word overlap only)</dt>
                          <dd>
                            {retestOutcome.comparison.evidence.persisted
                              ? `Your original wording largely came back in turn ${retestOutcome.comparison.evidence.turn}: `
                              : `Closest to your original line was turn ${retestOutcome.comparison.evidence.turn}, and the wording changed: `}
                            <span className="italic">&ldquo;{retestOutcome.comparison.evidence.excerpt}&rdquo;</span>
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                  )}
                  {retestOutcome.secondOpinion && (
                    <p className="mt-2 text-xs" data-testid="repair-second-opinion">
                      <span className="font-semibold text-ink3">Another angle (unvalidated): </span>
                      {retestOutcome.secondOpinion.suggestion}
                    </p>
                  )}
                </>
              ) : (
                <>
                  This debate was a deliberate retest, and no verdict was recorded for it. Progress tracks the later
                  observable movement instead.
                </>
              )}
            </div>
          )}

          {/* One strength, grounded in the debate */}
          {highlight && (
            <div>
              <p className="text-xs uppercase tracking-wide text-ink3">You did well</p>
              <p className="mt-1 text-base font-semibold">{highlight.headline}</p>
              <p className="mt-0.5 text-sm text-ink3">{highlight.evidence}</p>
            </div>
          )}

          {/* One main weakness + why it matters (+ repeated-weakness signal) */}
          {weakness && (
            <div className="rounded-lg border border-[var(--speak)]/30 bg-[var(--speak-soft)] p-4" data-testid="main-weakness">
              <p className="text-xs uppercase tracking-wide text-[var(--speak)]">
                {weakness.repair?.practiceOnly ? "This debate's read" : "Main weakness"}
              </p>
              <p className="mt-1 text-base font-semibold">{weakness.headline}</p>
              <p className="mt-1 text-sm leading-6 text-ink2">{weakness.whyItMatters}</p>
              {/* The evidence for the diagnosis stays visible even after the repair panel collapses. */}
              {weakness.repair?.sourceText && !weakness.repair.practiceOnly && (
                <figure className="mt-2 border-l-2 border-[var(--speak)]/40 pl-3" data-testid="weakness-evidence">
                  <figcaption className="text-xs text-ink3">
                    {repairSourceOwner(weakness.repair, view.argGraph) === "opponent" ? "The opposing move" : "Seen in your argument"}
                    {typeof weakness.repair.sourceRound === "number" ? ` · round ${weakness.repair.sourceRound}` : ""}
                  </figcaption>
                  <blockquote className="room-quote mt-0.5">
                    “{weakness.repair.sourceText.length > 280 ? `${weakness.repair.sourceText.slice(0, 277).trimEnd()}…` : weakness.repair.sourceText}”
                  </blockquote>
                </figure>
              )}
              {closeCallNote(weakness) && (
                <p className="mt-2 text-xs leading-5 text-ink3" data-testid="weakness-close-call">{closeCallNote(weakness)}</p>
              )}
              {snapshot?.uncertainty && snapshot.uncertainty.length > 0 && (
                <p className="mt-1 text-xs leading-5 text-ink3" data-testid="weakness-uncertainty">Read with care: {snapshot.uncertainty[0]}</p>
              )}
              <div className="mt-3">
                {feedbackMissed ? (
                  <p role="status" className="text-xs text-ink3" data-testid="weakness-feedback-thanks">Thanks, noted. This helps check how often the feedback misses.</p>
                ) : (
                  <button
                    type="button"
                    className="text-xs text-ink3 underline underline-offset-2"
                    data-testid="weakness-feedback-missed"
                    onClick={() => {
                      setFeedbackMissed(true);
                      trackEvent("weakness_feedback_missed", { format, debateId });
                    }}
                  >
                    This feedback missed
                  </button>
                )}
              </div>
              {recurrenceAlert && (
                <p className="mt-2 text-xs leading-5 text-ink3" data-testid="weakness-came-back">
                  {recurrenceAlertNote(recurrenceAlert)}
                </p>
              )}
              {snapshot?.recurrence?.label && (
                <p className="mt-2 text-xs font-medium text-[var(--speak)]" data-testid="weakness-recurrence">
                  ↻ {snapshot.recurrence.label}
                </p>
              )}
            </div>
          )}

          {/* Primary action: fix it now — straight to the repair exercise */}
          {weakness && !view.repaired && <FixThisNowButton onClick={scrollToRepair} debateId={debateId} />}

          {/* Repair status once recorded (replays land here) */}
          {view.repaired && (
            <div className="flex items-center gap-2 text-sm text-ink2" data-testid="repair-status">
              <span className="text-[var(--success)]">✓</span>
              Repair completed for this debate — your next debates test whether it stuck.
            </div>
          )}
          {view.repaired && (
            <p className="mt-1.5 text-xs text-ink3" data-testid="repair-next-step">
              Your next deliberate retest is the product&rsquo;s part of the bargain: a different topic,
              then a real read on whether the same weakness reappears when you argue it again.
              It arrives with a later debate, not on a calendar day.
            </p>
          )}

          {/* Performance is length-normalized; XP remains cumulative reward volume. */}
          <div className="flex items-baseline gap-3 pt-1">
            <span className="text-xs uppercase tracking-wide text-ink3">Performance</span>
            <span className="tabular text-xl font-bold">{view.performanceScore}/100</span>
            <span className="tabular text-sm text-[var(--accent)]">+{view.totalScore + (view.bonusXP ?? 0)} XP</span>
            {view.topRewardLabel && <span className="text-xs text-ink3">· {view.topRewardLabel}</span>}
            {view.topRewardDetail && <span className="text-xs text-ink3">({view.topRewardDetail})</span>}
          </div>
          {view.honestyNote && <p className="text-xs leading-5 text-ink3">{view.honestyNote}</p>}
          <ValidationStatusLine validation={soloValidation} testId="solo-validation-state" />
          {view.summarySource === "fallback" && (
            <p className="rounded-lg border border-[var(--rule)] bg-surface-2 px-3 py-2 text-xs leading-5 text-ink3" role="status">
              Detailed generated feedback was unavailable for this finish. Performance, the main weakness, repair guidance and progress signals still come from the stored deterministic assessment.
            </p>
          )}

          {trainingSummary && (trainingSummary.speechTurns > 0 || Object.keys(trainingSummary.modeCounts).some((mode) => mode !== "text")) && (
            <section className="rounded-lg border border-[var(--rule)] bg-surface-2 p-4" aria-labelledby="delivery-analysis-heading">
              <p className="text-xs uppercase tracking-wide text-ink3">Mode-specific analysis</p>
              <h2 id="delivery-analysis-heading" className="mt-1 text-sm font-semibold">Pressure and delivery</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {trainingSummary.avgPaceWpm !== null && (
                  <div>
                    <p className="text-xs text-ink3">Average pace</p>
                    <p className="tabular text-sm font-semibold">{trainingSummary.avgPaceWpm} WPM</p>
                  </div>
                )}
                {trainingSummary.avgSpeechQuality !== null && (
                  <div>
                    <p className="text-xs text-ink3">Delivery composite</p>
                    <p className="tabular text-sm font-semibold">{trainingSummary.avgSpeechQuality}/100</p>
                  </div>
                )}
                {trainingSummary.avgFillerDensity !== null && (
                  <div>
                    <p className="text-xs text-ink3">Fillers</p>
                    <p className="tabular text-sm font-semibold">{trainingSummary.avgFillerDensity} / 100 words</p>
                  </div>
                )}
                {trainingSummary.avgElapsedSeconds !== null && (
                  <div>
                    <p className="text-xs text-ink3">Response time</p>
                    <p className="tabular text-sm font-semibold">{trainingSummary.avgElapsedSeconds}s avg</p>
                  </div>
                )}
              </div>
              {trainingSummary.paceChangeWpm !== null && trainingSummary.speechTurns >= 2 && (
                <p className="mt-3 text-xs text-ink3">
                  Pace changed {trainingSummary.paceChangeWpm > 0 ? "+" : ""}{trainingSummary.paceChangeWpm} WPM from your first to last measured speech turn.
                </p>
              )}
              <p className="mt-3 text-xs leading-5 text-ink3">
                Delivery observations are separate from the argument score. They describe pace, wording and timing in this training mode, not accent, voice quality or general ability.
              </p>
            </section>
          )}

          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                trackEvent("full_analysis_opened", { format, debateId });
                setShowFullAnalysis((v) => !v);
              }}
              aria-expanded={showFullAnalysis}
              className="btn btn-ghost px-3 py-1.5 text-xs underline underline-offset-2"
              data-testid="toggle-full-analysis"
            >
              {showFullAnalysis ? "Hide full analysis" : "View full analysis"}
            </button>
            {view.fresh && side && (() => {
              // Wordle-style share: today's number, side, one square per
              // opponent move answered or dropped, repair state. No text
              // from the debate, no score.
              const card: ShareCardInput = {
                dayNumber: dailyNumber(topicDate && /^\d{4}-\d{2}-\d{2}/.test(topicDate) ? topicDate : new Date().toISOString()),
                side,
                marks: soloRoundMarks(view.argGraph),
                repaired: view.repaired,
                streak: freshResult?.streak,
              };
              return (
                <ShareResultButton
                  title="Daily Debate"
                  text={shareText(card)}
                  path={sharePath(card)}
                  onShared={() => trackEvent("result_shared", { format, side, debateId })}
                />
              );
            })()}
            {view.fresh && (
              <button type="button" onClick={copyResult} aria-label="Copy summary" className="btn btn-ghost px-3 py-1.5 text-xs">
                <span aria-hidden="true">{copyState === "copied" ? "Copied!" : copyState === "failed" ? "Copy failed" : "Copy summary"}</span>
                {/* The button's label changes with no focus move, so the
                    confirmation is invisible to a screen reader unless it is
                    announced separately. */}
                <span className="sr-only" role="status">
                  {copyState === "copied" ? "Summary copied to clipboard" : copyState === "failed" ? "Copy failed" : ""}
                </span>
              </button>
            )}
            {/* Kialo Edu's plain-text export and DebateOwl's saved-work export
                both let a learner keep the full record, not just a blurb. This
                uses the canonical result data, so the downloaded flow and
                sources cannot disagree with the on-screen score. Replays get it
                too: History is the other half of the export story. */}
            <DownloadRecordButton
              text={debateRecordText({
                view,
                motion: { title: topicTitle, prompt: topicPrompt, date: topicDate },
                formatLabel: formatLabelFor(format),
                side,
                retest: retestOutcome
                  ? { outcome: retestOutcome.outcome, skillLabel: retestOutcome.skillLabel, detail: retestOutcome.detail }
                  : null,
              })}
              filename={debateRecordFilename(topicDate, side)}
              onDownload={() => trackEvent("debate_record_downloaded", { format, debateId })}
            />
            {view.fresh && side && rematch && (
              <RematchActions
                topicId={rematch.topicId}
                side={side}
                format={format}
                persona={rematch.persona}
                difficulty={rematch.difficulty}
              />
            )}
            {!view.fresh && (
              <Link href="/history" className="btn btn-ghost px-3 py-1.5 text-xs">
                All debates
              </Link>
            )}
            {view.fresh && (
              <Link href="/" className="btn btn-ghost px-3 py-1.5 text-xs">
                Back to today
              </Link>
            )}
          </div>

          {showFullAnalysis && (
            <div className="flex flex-col gap-4 border-t border-[var(--rule)] pt-4" data-testid="full-analysis">
              {summary ? (
                <>
                  <p className="text-sm text-ink3">{summary.overallFeedback}</p>
                  {summary.strengths.length > 0 && (
                    <div>
                      <p className="text-xs uppercase tracking-wide text-ink3">Strengths</p>
                      <ul className="list-inside list-disc text-sm text-ink3">
                        {summary.strengths.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {summary.improvements.length > 0 && (
                    <div>
                      <p className="text-xs uppercase tracking-wide text-ink3">To improve</p>
                      <ul className="list-inside list-disc text-sm text-ink3">
                        {summary.improvements.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-ink3">
                  Detailed model feedback is only generated when a debate is finished. This replay shows the
                  deterministic story above.
                </p>
              )}
              <DebateSources sources={sources} />
              {snapshot?.uncertainty && snapshot.uncertainty.length > 0 && (
                <div className="rounded-lg border border-[var(--review)]/30 bg-[var(--review-soft)] px-4 py-3" data-testid="result-uncertainty">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--review)]">About this read</p>
                  <ul className="mt-1 list-inside list-disc text-xs leading-5 text-ink3">
                    {snapshot.uncertainty.map((u) => (
                      <li key={u}>{u}</li>
                    ))}
                  </ul>
                </div>
              )}
              {view.argGraph && (
                <>
                  {/* The flow sheet is the readable layer: a per-round ledger
                      of what was answered and dropped, taken from the same
                      canonical opportunity set as the result above. */}
                  <RoundFlow graph={view.argGraph} />
                  <ArgGraphInline graph={view.argGraph} playerAName="You" playerBName="AI opponent" />
                  <TrackingGrid graph={view.argGraph} />
                </>
              )}
              <Link href="/leaderboard" className="btn btn-ghost self-start px-3 py-1 text-xs">
                View leaderboard
              </Link>
            </div>
          )}
        </div>

        {/* The repair exercise: failed attempts stay retryable. A replay
            that was ALREADY successfully repaired before this page load starts
            collapsed; if success happens during this visit, keep the mounted
            panel so the user can read the feedback they just earned. */}
        {view.argGraph && weakness && !completedRepaired && (
          <div ref={repairRef}>
            <ArgumentRepair
              key={debateId}
              graph={view.argGraph}
              debateId={debateId}
              presetTarget={weakness.repair}
              validation={repairValidation}
              onCompleted={(repair) => {
                if (repair.succeeded) onRepairSucceeded();
              }}
            />
          </div>
        )}
      </div>
    );
}
