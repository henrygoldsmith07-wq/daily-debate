"use client";

import { guestChallengeSide } from "@/lib/guestSide";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import PageHeader from "./PageHeader";
import SidePicker, { type SideChoice } from "./SidePicker";
import WeekStreak from "./WeekStreak";
import ShareResultButton from "./ShareResultButton";
import { dailyNumber, guestRoundMark, LIVE_GUEST_MOTION_ID, sharePath, shareText as buildShareText } from "@/lib/shareCard";
import { addGuestPracticeDay, GUEST_PRACTICE_DAYS_KEY, parseGuestPracticeDays, weekDays } from "@/lib/weekStreak";
import { findHoldback, GUEST_HOLDBACK_KEY, GUEST_HOLDBACKS, parseGuestHoldback, type GuestHoldback } from "@/lib/guestIntake";
import { changedWordsInRewrite } from "@/lib/wordDiff";
import {
  assessGuestPractice,
  assessGuestRepair,
  assessGuestResponse,
  assessGuestRetest,
  type GuestRepairAssessment,
  type GuestSkill,
} from "@/lib/guestAssessment";
import { guestMotionForDay, type GuestMotion } from "@/lib/guestMotions";
import { SKILL_DIMENSIONS, SKILL_ORDER } from "@/lib/skillTaxonomy";
import ValidationStatusLine from "./ValidationStatusLine";
import type { SurfaceValidation } from "@/lib/judgeValidation";
import {
  encodeGuestArenaProgress,
  encodeGuestLoopSummary,
  GUEST_ARENA_STORAGE_KEY,
  GUEST_LOOP_STORAGE_KEY,
  parseGuestArenaProgress,
  type GuestLoopSummary,
  type GuestArenaProgress,
} from "@/lib/guestLoop";
import { SPRINT_ESTIMATE_MINUTES } from "@/lib/sprint";
import { experimentalSurfacesEnabled } from "@/lib/featureFlags";
import { guestAccountBenefits } from "@/lib/guestAccountBenefits";
import { SIGN_UP_PATH } from "@/lib/authRedirect";
import ThinkingIndicator from "./ThinkingIndicator";
import PublicFooter from "./PublicFooter";
import { OPPONENT_PERSONA_LIST, type OpponentPersonaId } from "@/lib/opponentPersona";
import {
  buildLiveGuestMotion,
  emptyGuestLiveState,
  GUEST_LIVE_FALLBACK_OPPONENT,
  GUEST_LIVE_FALLBACK_RETEST,
  GUEST_LIVE_ROUNDS,
  guestLiveHistory,
  isGuestOpponentReply,
  type GuestLiveMotion,
  type GuestLiveState,
} from "@/lib/guestLive";
import type { GuestArenaMode } from "@/lib/guestLoop";
import { readTurnResponse, TURN_STREAM_ACCEPT } from "@/lib/turnStreamClient";

// Restore this tab's in-progress guest practice only after hydration. The
// server cannot read sessionStorage, so the first client render must also use
// fresh state. The hydrated session mounts once with the complete saved loop.
// Stale motion day or corrupt cache degrades to defaults silently.
function restoreArena(today: string, canRestore: boolean): {
  stage: Stage;
  side: "for" | "against";
  responses: string[];
  repair: { kind: GuestSkill; label: string; text: string; succeeded: boolean } | null;
  retestDemonstrated: boolean | null;
  retestAttempt?: GuestArenaProgress["retestAttempt"];
  repairAttempt: GuestArenaProgress["repairAttempt"] | null;
  responseDraft: GuestArenaProgress["responseDraft"];
  mode: GuestArenaMode | null;
  live: GuestLiveState | null;
} {
  const fresh = { stage: "home" as const, side: "for" as const, responses: [], repair: null, retestDemonstrated: null, repairAttempt: null, responseDraft: null, mode: null, live: null };
  if (!canRestore) return fresh;
  try {
    const parsed = parseGuestArenaProgress(window.sessionStorage.getItem(GUEST_ARENA_STORAGE_KEY));
    if (!parsed || parsed.motionDate !== today) throw new Error("stale or absent");
    return {
      stage: parsed.stage,
      side: parsed.side,
      responses: parsed.responses,
      repair: parsed.repair
        ? { kind: parsed.repair.kind as GuestSkill, label: parsed.repair.label, text: parsed.repair.text, succeeded: parsed.repair.succeeded }
        : null,
      retestDemonstrated: parsed.retestDemonstrated,
      retestAttempt: parsed.retestAttempt,
      repairAttempt: parsed.repairAttempt ?? null,
      responseDraft: parsed.responseDraft ?? null,
      mode: parsed.mode ?? null,
      live: parsed.live ?? null,
    };
  } catch {
    // Corrupt or stale cache degrades to a fresh home — never half-restored.
    return fresh;
  }
}

// The guest loop mirrors the signed-in product loop:
//   debate -> one weakness -> fix it now -> retest it -> see what moved.
//
// Two opponents, one loop:
//   * live (default when the server offers it): today's shared motion against
//     the real AI opponent, via the stateless /api/guest/turn route. Only the
//     transcript is sent, to generate the opponent's replies; nothing is stored.
//   * guided: a scripted sample case that never leaves the device. Chosen by
//     the learner ("Use a guided case instead"), or the automatic fallback
//     whenever the live opponent is unavailable, rate limited or failing.
// Feedback, the weakness, the repair and the retest check are the same
// deterministic local checks in both. Mid-practice progress sits in this tab's
// sessionStorage (a reload resumes where you left off), and the closing summary
// sits in localStorage for the signup form. The closing signup prompt appears
// only AFTER the learner has actually seen value.

type Stage = "home" | "debate" | "result" | "retest" | "done";

function Brand() {
  return (
    <Link href="/" className="home-brand-lockup" aria-label="Daily Debate home">
      <Image src="/logo.svg" alt="" width={30} height={30} className="rounded-lg" aria-hidden="true" />
      <span className="home-brand-copy">
        <span className="block text-sm font-semibold tracking-tight">Daily Debate</span>
        <span className="block text-xs uppercase tracking-[0.16em] text-ink3">Think in public</span>
      </span>
    </Link>
  );
}

// The guest's practised days, read from localStorage without a hydration
// mismatch: the server (and the first client paint) see an empty week.
function subscribeToStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}
function readGuestDays(): string | null {
  try {
    return window.localStorage.getItem(GUEST_PRACTICE_DAYS_KEY);
  } catch {
    return null;
  }
}

interface GuestHomeLive {
  /** Today's shared motion when the live opponent is on offer; null = guided only. */
  motion: GuestLiveMotion | null;
  mode: GuestArenaMode;
  persona: OpponentPersonaId;
  onPersona: (persona: OpponentPersonaId) => void;
  onMode: (mode: GuestArenaMode) => void;
  /** Why the learner is on the guided case after asking for the live one. */
  notice: string | null;
}

function GuestHome({
  motion,
  today,
  onStart,
  live,
}: {
  motion: GuestMotion;
  today: string;
  onStart: (side: "for" | "against") => void;
  live: GuestHomeLive;
}) {
  const isLive = live.mode === "live" && live.motion !== null;
  const shownTitle = isLive && live.motion ? live.motion.title : motion.motion;
  const shownTopic = isLive && live.motion ? live.motion.category?.trim() || "Today" : motion.topic;
  // Curated motions top out at 113 characters and generated titles at 140.
  // Only that exceptional tail uses a disclosure; ordinary titles stay whole.
  const discloseMotion = shownTitle.length > 120;
  const personaLabel = OPPONENT_PERSONA_LIST.find((p) => p.id === live.persona)?.label ?? "Balanced";
  const [side, setSide] = useState<SideChoice>("challenge");
  const rawDays = useSyncExternalStore(subscribeToStorage, readGuestDays, () => null);
  const practicedDays = parseGuestPracticeDays(rawDays);
  const hasPractised = practicedDays.length > 0;
  const week = weekDays(today, practicedDays);
  const [holdback, setHoldback] = useState<GuestHoldback | null>(null);

  useEffect(() => {
    try {
      setHoldback(parseGuestHoldback(window.localStorage.getItem(GUEST_HOLDBACK_KEY)));
    } catch {
      setHoldback(null);
    }
  }, []);

  const chooseHoldback = (id: GuestHoldback) => {
    setHoldback(id);
    try {
      window.localStorage.setItem(GUEST_HOLDBACK_KEY, id);
    } catch {
      // Storage can be unavailable (private mode, quota); the choice still holds for this visit.
    }
  };

  const holdbackOption = holdback ? findHoldback(holdback) : null;

  const resolveSide = (): "for" | "against" => (side === "challenge" ? guestChallengeSide() : side);

  return (
    <div className="app-shell app-shell-guest">
      <div className="app-main">
        <header className="app-topbar app-topbar-guest">
          <Brand />
          <Link href="/login" className="btn btn-secondary px-3 py-1.5 text-xs">
            Sign in
          </Link>
        </header>

        <main tabIndex={-1} id="main" className={`app-content guest-onboarding ${hasPractised ? "max-w-2xl" : "max-w-5xl"}`}>
          <div className={`guest-entry${hasPractised ? " guest-entry-returning" : ""}`}>
          {!hasPractised ? (
            <section className="guest-welcome" aria-labelledby="guest-welcome-title">
              <h1 id="guest-welcome-title">Make your case.<br /><span>Then make it stronger.</span></h1>
              <p className="guest-welcome-copy">Try a short debate, find one gap in your reasoning, and rewrite it with a clear next move.</p>
            </section>
          ) : <PageHeader
            eyebrow="Guest practice"
            title="Today"
            description="One short debate. One clear next move. Try the full learning loop before creating an account."
            actions={<span className="pill">Guest mode</span>}
          />}

          {hasPractised && holdbackOption && (
            <p className="guest-intake-focus" data-testid="guest-intake-focus">Your focus: <strong>{holdbackOption.feature}</strong></p>
          )}

          {!hasPractised && (
            <section className="guest-intake" aria-labelledby="guest-intake-title" data-testid="guest-intake">
              <h2 id="guest-intake-title">What&apos;s holding your case back?</h2>
              <div className="guest-intake-options">
                {GUEST_HOLDBACKS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className="guest-intake-option"
                    aria-pressed={holdback === option.id}
                    data-testid={`guest-intake-${option.id}`}
                    onClick={() => chooseHoldback(option.id)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              {holdbackOption && (
                <div className="guest-intake-payoff" role="status" data-testid="guest-intake-payoff">
                  <p className="guest-intake-feature">{holdbackOption.feature}</p>
                  <p className="guest-intake-payoff-copy">{holdbackOption.payoff}</p>
                </div>
              )}
            </section>
          )}

          {!hasPractised && (
            <section className="guest-repair-preview" aria-labelledby="guest-preview-heading" data-testid="guest-repair-preview">
              <div className="guest-preview-heading">
                <h2 id="guest-preview-heading">One move can change your case.</h2>
                <span>Illustrative example</span>
              </div>
              <div className="guest-preview-original">
                <p className="guest-preview-label">A first draft</p>
                <blockquote>&ldquo;Schools should start later. It would be better for students.&rdquo;</blockquote>
              </div>
              <p className="guest-preview-cue"><span aria-hidden="true">↳</span> Give a reason: how would a later start help?</p>
              <div className="guest-preview-rewrite">
                <p className="guest-preview-label">With the reasoning made visible</p>
                <blockquote>&ldquo;Schools should start later <mark>because more time to sleep could help students arrive ready to concentrate.</mark>&rdquo;</blockquote>
              </div>
              <p className="guest-preview-note">A clearer link, not a proven claim. Your feedback starts from what you actually write.</p>
            </section>
          )}

          <section
            className={`home-motion-card surface-card${discloseMotion ? " home-motion-card-has-disclosure" : ""}`}
            aria-labelledby={discloseMotion ? undefined : "guest-motion"}
            aria-label={discloseMotion ? "Today's motion" : undefined}
          >
            <div className="home-motion-heading">
              <p className="home-motion-daynum" data-testid="home-motion-daynum">No. {dailyNumber(today)}</p>
              <div className="home-motion-heading-copy">
                <p className="home-motion-kicker">Today&apos;s motion · {hasPractised ? "your next practice" : "your first practice"}</p>
                <p className="home-motion-meta">
                  {shownTopic} · {GUEST_LIVE_ROUNDS} rounds
                </p>
              </div>
              <span className="pill border-[var(--speak)]/30 bg-[var(--speak-soft)] text-[var(--speak)]" data-testid="guest-mode-pill">
                {isLive ? "Live AI opponent" : "Guided case"}
              </span>
            </div>

            <div className="home-motion-body">
              <div>
                {discloseMotion ? (
                  <details className="home-motion-disclosure" data-testid="guest-motion-disclosure">
                    <summary className="home-motion-disclosure-summary">
                      <span className="home-motion-title home-motion-disclosure-preview">{shownTitle}</span>
                      <span className="home-motion-disclosure-cue home-motion-disclosure-open">Read full motion</span>
                      <span className="home-motion-disclosure-cue home-motion-disclosure-close">Show less</span>
                    </summary>
                    <h2 id="guest-motion" className="home-motion-title home-motion-disclosure-full">{shownTitle}</h2>
                  </details>
                ) : (
                  <h2 id="guest-motion" className="home-motion-title">{shownTitle}</h2>
                )}
                <p className="home-motion-prompt">
                  {isLive
                    ? "An AI opponent takes the other side. You answer in a few sentences."
                    : "Answer a sample opposing case in a few sentences. Your feedback comes from what you write."}
                </p>
              </div>

              {live.notice ? (
                <p className="home-start-note" role="status" data-testid="guest-live-notice">
                  {live.notice}
                </p>
              ) : null}

              <div className="home-side-label">
                Your side: <strong>{resolveSide() === "for" ? "For" : "Against"}</strong>{isLive ? ` · ${personaLabel} opponent` : ""}
              </div>
              <SidePicker side={side} onChange={setSide} ariaLabel="Choose a side" />
              {side === "challenge" && <p className="home-start-note" data-testid="guest-challenge-side">Today&apos;s pick for you: <strong>{resolveSide() === "for" ? "For" : "Against"}</strong>. You can change it.</p>}
              <p className="home-start-note guest-coaching-line"><strong>Coaching focus:</strong> {isLive ? "Answer what the opponent actually said." : motion.coachingFocus}</p>
              {isLive && (
                <details className="home-motion-details">
                  <summary className="home-motion-details-summary">
                    <span data-testid="guest-opponent-summary">Opponent: {personaLabel}</span>
                    <span className="home-motion-details-chevron" aria-hidden="true">+</span>
                  </summary>
                  <div className="guest-options-body">
                    <div className="grid grid-cols-2 gap-2">
                      {OPPONENT_PERSONA_LIST.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => live.onPersona(p.id)}
                          aria-pressed={live.persona === p.id}
                          className={`rounded-xl border px-3 py-2 text-left text-sm ${live.persona === p.id ? "border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]" : "border-[var(--rule)] bg-surface-2 text-ink2"}`}
                          data-testid={`guest-persona-${p.id}`}
                        >
                          {p.label}
                          <span className="mt-0.5 block text-xs font-normal leading-4 opacity-80">{p.tagline}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </details>
              )}

              <div className="home-start-block">
                <p className="home-start-note" id="guest-practice-privacy">
                  {isLive
                    ? "An AI provider receives your answers for replies and may log them. Practice is saved only in this browser tab."
                    : "Guided practice stays on this device. Nothing you write is sent to an AI provider."}
                </p>
                <button
                  type="button"
                  onClick={() => onStart(resolveSide())}
                  aria-describedby="guest-practice-privacy"
                  className="home-start-button btn btn-primary px-4 py-3 text-sm"
                >
                  Start a free practice <span aria-hidden="true">→</span>
                </button>
                <ol className="guest-practice-path" aria-label="Your practice includes">
                  <li><span>1</span> Debate</li>
                  <li><span>2</span> Repair one move</li>
                  <li><span>3</span> Try it again</li>
                </ol>
                {/* The e2e guest-honesty spec asserts the exact "Guest mode"
                    label here: a first-time visitor must be able to tell,
                    next to the action, that this rep is device-local. */}
                <p className="guest-start-reassurance">
                  <span>Guest mode</span> · About {SPRINT_ESTIMATE_MINUTES} minutes. No account needed. No timer — start with what you think.
                </p>
                {live.motion ? (
                  <button
                    type="button"
                    onClick={() => live.onMode(isLive ? "guided" : "live")}
                    className="home-start-note text-left underline underline-offset-2"
                    data-testid="guest-mode-switch"
                  >
                    {isLive
                      ? "Use a guided case instead — nothing leaves this device"
                      : "Debate the live AI opponent on today's motion instead"}
                  </button>
                ) : null}
              </div>
            </div>
          </section>

          </div>

          {hasPractised && <WeekStreak days={week} note="kept on this device" />}

          <details id="guest-skills" className="home-motion-details surface-card p-4">
            <summary className="home-motion-details-summary">What this practice measures</summary>
            <p className="mt-1 max-w-none text-ink2">
              The full product coaches seven reasoning skills, listed below. Guest practice is a quick local
              check of five of the moves behind them (a clear claim, a reason, answering the opponent, comparing
              impact, and naming evidence). It shows you one thing you did well and one thing to fix — never a
              metric number or a rating.
            </p>
            <ol className="guest-skills-ledger">
              {SKILL_ORDER.map((k) => (
                <li key={k} className="guest-skills-row">
                  <p className="guest-skills-label">{SKILL_DIMENSIONS[k].label}</p>
                  <p className="guest-skills-desc">{SKILL_DIMENSIONS[k].skill}</p>
                </li>
              ))}
            </ol>
          </details>

            <details className="home-motion-details surface-card p-4">
              <summary className="home-motion-details-summary">With an account · Free</summary>
              <div className="home-secondary-grid mt-4">
                {guestAccountBenefits(experimentalSurfacesEnabled()).map((item) => (
                  <article key={item.title} className="home-secondary-card">
                    <p className="home-secondary-kicker">{item.kicker}</p>
                    <h3>{item.title}</h3>
                    <p>{item.copy}</p>
                  </article>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Link href={SIGN_UP_PATH} className="btn btn-primary px-4 py-2.5 text-sm">
                  Create a free account
                </Link>
                <Link href="/login" className="text-xs text-ink3 underline underline-offset-2 hover:text-ink2">
                  Already have an account? Sign in
                </Link>
              </div>
              <p className="mt-4 text-xs leading-5 text-ink3">
                Running a class or debate club?{" "}
                <Link href="/schools" className="underline underline-offset-2 hover:text-ink2">
                  See Daily Debate for schools and clubs
                </Link>
                .
              </p>
            </details>
        </main>
        <PublicFooter />
      </div>
    </div>
  );
}

interface GuestOpponentPending {
  /** Round index being generated; GUEST_LIVE_ROUNDS = the retest challenge. */
  index: number;
  text: string;
  status: "loading" | "error";
  message?: string;
}

interface GuestDebateLive {
  pending: GuestOpponentPending | null;
  personaLabel: string;
  onRetry: (index: number) => void;
  onGuided: (index: number) => void;
}

function GuestDebate({
  motion,
  side,
  rounds,
  onRoundSubmit,
  onFinish,
  initialRound,
  initialResponse,
  initialDraft,
  onDraftChange,
  live,
  notice,
}: {
  motion: GuestMotion;
  side: "for" | "against";
  rounds: GuestMotion["rounds"];
  onRoundSubmit: (roundIndex: number, response: string) => void;
  onFinish: () => void;
  /** Resume a reloaded tab at the first unanswered round (completed rounds are kept). */
  initialRound?: number;
  /** Saved answer when all rounds are complete but the result has not been opened. */
  initialResponse?: string;
  /** Unsubmitted text for this round, restored from this tab's snapshot. */
  initialDraft?: GuestArenaProgress["responseDraft"];
  /** Keep the latest unsubmitted text in the same tab-local snapshot. */
  onDraftChange?: (roundIndex: number, text: string) => void;
  /** Live opponent state; absent for the guided case, whose rounds are all scripted. */
  live?: GuestDebateLive;
  /** One line explaining a switch to the guided case mid-flow. */
  notice?: string | null;
}) {
  const [round, setRound] = useState(() => Math.min(Math.max(initialRound ?? 0, 0), rounds.length - 1));
  const [response, setResponse] = useState(
    initialResponse ?? (initialDraft?.round === round ? initialDraft.text : ""),
  );
  const [submitted, setSubmitted] = useState(!!initialResponse);
  const activeRound = rounds[round];
  const pendingHere = live?.pending && live.pending.index === round ? live.pending : null;
  // The opponent's move is ready once its text has been committed; until then
  // a live round shows the reply as it streams in, and the composer waits.
  const opponentReady = activeRound.opponent.trim().length > 0;
  const opponentText = opponentReady ? activeRound.opponent : pendingHere?.text ?? "";
  const opponentFailed = !opponentReady && pendingHere?.status === "error";
  const assessment = submitted ? assessGuestResponse(response, activeRound.opponent, round) : null;

  function submit() {
    if (!opponentReady || response.trim().length < 12) return;
    onRoundSubmit(round, response.trim());
    setSubmitted(true);
  }

  function next() {
    if (round === rounds.length - 1) {
      onFinish();
      return;
    }
    setRound((current) => current + 1);
    setResponse("");
    setSubmitted(false);
  }

  return (
    <div className="app-shell app-shell-guest">
      <div className="app-main">
        <header className="app-topbar app-topbar-guest">
          <Brand />
          <div className="flex items-center gap-3 text-xs text-ink3">
            <span className="hidden sm:inline">Practice mode</span>
            <span className="pill">Guest rep</span>
          </div>
        </header>
        <main tabIndex={-1} id="main" className="app-content max-w-5xl lg:grid lg:grid-cols-[1fr_280px] lg:items-start lg:gap-6">
          <section className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--speak)]">Today&apos;s motion</p>
                <h1 className="page-title mt-2">{motion.motion}</h1>
              </div>
              <span className="pill">{side === "for" ? "You: make the case" : "You: push back"}</span>
            </div>
            <div role="img" className="mt-6 flex items-center gap-2" aria-label={`Round ${round + 1} of ${rounds.length}`}>
              {rounds.map((item, index) => (
                <div
                  key={item.label}
                  className={`h-1.5 flex-1 rounded-full ${index <= round ? "bg-[var(--speak)]" : "bg-[var(--line)]"}`}
                />
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between text-xs text-ink3">
              <span>Round {round + 1} of {rounds.length} · {activeRound.label}</span>
              {/* No fabricated countdown: guest practice is untimed and free.
                  Showing "~2 min left" next to a round that never expires
                  invents urgency the flow does not have. */}
              <span>{round + 1 === rounds.length ? "Final round" : "Take your time"}</span>
            </div>
            {notice ? (
              <p className="mt-3 text-xs leading-5 text-ink3" role="status" data-testid="guest-live-notice">
                {notice}
              </p>
            ) : null}

            <div className="mt-6 space-y-4">
              <div className="flex gap-3">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--surface-2)] text-xs font-semibold text-ink3">AI</div>
                <div
                  className="max-w-2xl rounded-2xl rounded-tl-sm border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm leading-6 text-ink2"
                  data-testid="guest-opponent"
                  aria-live="polite"
                  aria-busy={!opponentReady}
                >
                  <p className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-ink3">
                    {live ? `Opponent · ${live.personaLabel}` : "Opponent"}
                  </p>
                  {opponentText}
                  {!opponentReady && !opponentFailed ? <ThinkingIndicator label={opponentText ? "Still writing" : "Opponent is thinking"} /> : null}
                </div>
              </div>
              {opponentFailed && live ? (
                <div className="surface-card p-4" role="alert" data-testid="guest-opponent-error">
                  <p className="text-sm font-semibold">The opponent couldn&apos;t answer.</p>
                  <p className="mt-1 text-sm text-ink2">{pendingHere?.message ?? "Try again, or carry on with a guided challenge."}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => live.onRetry(round)} className="btn btn-primary px-4 py-2 text-sm">
                      Try again
                    </button>
                    <button type="button" onClick={() => live.onGuided(round)} className="btn btn-secondary px-4 py-2 text-sm">
                      Carry on with a guided challenge
                    </button>
                  </div>
                </div>
              ) : null}
              {submitted && (
                <div className="ml-auto flex max-w-2xl justify-end gap-3">
                  <div className="rounded-2xl rounded-tr-sm bg-[var(--speak)] px-4 py-3 text-sm leading-6 text-[var(--on-speak)]">
                    {response}
                  </div>
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--speak-soft)] text-xs font-semibold text-[var(--speak)]">YOU</div>
                </div>
              )}
            </div>

            {!submitted ? (
              <div className="surface-card mt-6 p-4 sm:p-5">
                <label htmlFor="guest-response" className="text-xs font-semibold uppercase tracking-[0.14em] text-ink3">Your response</label>
                <p className="mt-2 text-sm text-ink2">{activeRound.prompt}</p>
                <textarea
                  id="guest-response"
                  disabled={!opponentReady}
                  value={response}
                  onChange={(event) => {
                    const next = event.target.value;
                    setResponse(next);
                    onDraftChange?.(round, next);
                  }}
                  placeholder="Write 2-4 sentences..."
                  rows={5}
                  aria-describedby="guest-response-count"
                  maxLength={4000}
                  className="field mt-4 resize-none text-sm leading-6"
                />
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <span id="guest-response-count" className="text-xs text-ink3">{response.trim().length}/12 minimum characters</span>
                  {/* Announce only the threshold crossing, not every keystroke. */}
                  <span className="sr-only" role="status">{response.trim().length >= 12 ? "Ready to submit." : ""}</span>
                  <button type="button" onClick={submit} disabled={!opponentReady || response.trim().length < 12} className="btn btn-primary px-4 py-2 text-sm">
                    Send response <span aria-hidden="true">→</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="surface-raised mt-6 p-4 sm:p-5" aria-live="polite" data-testid="guest-round-feedback">
                <div className="flex items-start gap-3">
                  <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--success-soft)] text-sm text-[var(--success)]">✓</div>
                  <div>
                    <p className="text-sm font-semibold">Round reviewed</p>
                    <p className="mt-1 text-sm leading-6 text-ink2">{assessment?.strength}</p>
                    <p className="mt-2 text-sm leading-6 text-ink2">
                      <span className="font-semibold text-ink">Next move:</span> {assessment?.nextMove}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {assessment?.chips.map((chip) => (
                    <span
                      key={chip.label}
                      className={chip.observed
                        ? "pill border-[var(--success)]/30 bg-[var(--success-soft)] text-[var(--success)]"
                        : "pill border-[var(--review)]/30 bg-[var(--review-soft)] text-[var(--review)]"}
                    >
                      {chip.label} · {chip.observed ? "observed" : "not yet"}
                    </span>
                  ))}
                </div>
                <p className="mt-3 text-xs leading-5 text-ink3">
                  This is a local text check of observable features, not a debate score.
                </p>
                <button type="button" onClick={next} className="btn btn-primary mt-5 w-full px-4 py-3 text-sm">
                  {round === rounds.length - 1 ? "See my result" : "Take the next round"} <span aria-hidden="true">→</span>
                </button>
              </div>
            )}
          </section>

          <aside className="mt-6 space-y-4 lg:mt-0">
            <div className="surface-card p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink3">Round goal</p>
              <p className="mt-2 text-sm font-semibold">{activeRound.label}</p>
              <p className="mt-2 text-sm leading-6 text-ink3">{activeRound.prompt}</p>
            </div>
            <div className="surface-card p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink3">Coach lens</p>
              <div className="mt-3 space-y-3">
                {[
                  ["Claim", "Make one point"],
                  ["Reasoning", "Show why it follows"],
                  ["Opponent", "Answer their actual case"],
                ].map(([label, detail]) => (
                  <div key={label} className="flex gap-2 text-xs">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--speak)]" />
                    <span>
                      <span className="font-semibold text-ink">{label}</span>
                      <span className="ml-1 text-ink3">{detail}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <p className="px-1 text-xs leading-5 text-ink3">
              Guest feedback only checks what is visible in your wording{live ? "; the AI only writes the opponent's replies" : ""}. An account saves your debates and keeps coaching you on the same weakness over time.
            </p>
          </aside>
        </main>
      </div>
    </div>
  );
}

function GuestResult({
  motion,
  side,
  responses,
  repairSucceeded,
  attempt,
  onAttemptChange,
  validation,
  onRepairSucceeded,
  onRetest,
  onSignUp,
  onRestart,
}: {
  motion: GuestMotion;
  side: "for" | "against";
  responses: string[];
  repairSucceeded: boolean;
  /** The current rewrite and whether its feedback has been submitted. */
  attempt: { response: string; submitted: boolean };
  onAttemptChange: (attempt: { response: string; submitted: boolean }) => void;
  /** Live judge-output validation for this surface, from the report the page loaded. */
  validation?: SurfaceValidation | null;
  /** Called with the accepted rewrite so the retest checks the same move. */
  onRepairSucceeded: (kind: GuestSkill, label: string, text: string, succeeded: boolean) => void;
  /** Move to the deliberate retest. Only offered once a repair succeeded. */
  onRetest: () => void;
  /** Called when the guest follows a sign-up link before taking the retest. */
  onSignUp?: () => void;
  onRestart: () => void;
}) {
  const rounds = motion.rounds;
  const assessment = assessGuestPractice(responses, rounds.map((round) => round.opponent));
  const sourceRound = rounds[assessment.sourceResponseIndex];
  const repair = attempt.response;
  // Re-running the same deterministic check restores the same feedback the
  // learner saw when the repair was submitted.
  const repairAssessment: GuestRepairAssessment | null = attempt.submitted
    ? assessGuestRepair(assessment.weakness.kind, repair.trim(), sourceRound?.opponent ?? "")
    : null;

  function submitRepair() {
    if (repair.trim().length < 12) return;
    const outcome = assessGuestRepair(assessment.weakness.kind, repair.trim(), sourceRound?.opponent ?? "");
    onAttemptChange({ response: repair, submitted: true });
    if (outcome.succeeded) {
      // The accepted rewrite is handed to the retest so it checks the SAME move
      // that was just repaired, not a fresh guess at what was weak.
      onRepairSucceeded(assessment.weakness.kind, assessment.weakness.label, repair.trim(), outcome.succeeded);
    }
  }

  const observations = [
    ["Clear claim", assessment.counts.claim],
    ["Reasoning link", assessment.counts.reasoning],
    ["Opponent addressed", assessment.counts.rebuttal],
    ["Impact compared", assessment.counts.impact],
    ["Named evidence", assessment.counts.evidence],
  ] as const;
  // The headline counts kinds of move that showed up at least once — the same
  // observations listed below, summed, never a score or a rating.
  const movesFound = observations.filter(([, count]) => count > 0).length;
  // Wordle-style: day number (only for today's shared motion), side, one
  // square per round, repair state. No words from the learner's writing.
  const shareCard = {
    ...(motion.id === LIVE_GUEST_MOTION_ID ? { dayNumber: dailyNumber(new Date().toISOString()) } : {}),
    side,
    marks: responses.map((response, index) => {
      const chips = assessGuestResponse(response, rounds[index]?.opponent ?? "", index).chips;
      const seen = (label: string) => chips.some((chip) => chip.label === label && chip.observed);
      return guestRoundMark({ opponent: seen("Opponent"), claim: seen("Claim"), reasoning: seen("Reasoning") });
    }),
    repaired: repairSucceeded || repairAssessment?.succeeded === true,
  };

  return (
    <div className="app-shell app-shell-guest">
      <div className="app-main">
        <header className="app-topbar app-topbar-guest">
          <Brand />
          <Link href="/login" className="btn btn-secondary px-3 py-1.5 text-xs">
            Sign in
          </Link>
        </header>
        <main tabIndex={-1} id="main" className="app-content max-w-2xl">
          <PageHeader
            eyebrow="Rep complete"
            title="Your practice result"
            description="One thing you did well, one thing to fix, then a quick rewrite to fix it."
            actions={<span className="pill">Guest preview</span>}
          />

          <section className="surface-card result-headline p-5 sm:p-6" aria-labelledby="guest-headline-caption" data-testid="guest-headline">
            <p id="guest-headline" className="result-headline-number">
              {movesFound}<span>/{observations.length}</span>
            </p>
            <p id="guest-headline-caption" className="result-headline-caption">debate moves showed up in your writing</p>
            {/* The observation summary lives once, here: which moves showed up
                and how often, pill by pill. A second grid repeating the same
                five labels below only made the page longer. */}
            <ul className="result-headline-moves" aria-label="Moves observed">
              {observations.map(([label, count]) => (
                <li key={label} className={`result-headline-move${count > 0 ? " is-found" : ""}`}>
                  {count > 0 ? "✓ " : ""}{label} {count}/{responses.length}
                </li>
              ))}
            </ul>
            {/* The pill denominators are response counts, not move counts:
                state the unit once, right under the row. */}
            <p className="text-xs leading-5 text-ink3">Counted across your {responses.length} responses</p>
            <div className="mt-3">
              <ShareResultButton title="Daily Debate" text={buildShareText(shareCard)} path={sharePath(shareCard)} />
            </div>
          </section>

          <section className="surface-card p-5 sm:p-6" data-testid="guest-result">
            {/* Counts live in the headline pills; this card keeps only the
                honest-methods line the learner needs to trust the reading. */}
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink3">How this was read</p>
            <ValidationStatusLine validation={validation} testId="guest-validation-state" />
            <p className="mt-3 text-xs leading-5 text-ink3">{assessment.note}</p>
          </section>

          <section className="surface-card p-5 sm:p-6" aria-labelledby="guest-strength-heading">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--success)]">You did well</p>
            {/* The strength is the finding itself, stated in the heading, not
                behind a generic label that adds a line without adding meaning. */}
            <h2 id="guest-strength-heading" className="mt-1 text-lg font-semibold leading-6">{assessment.strength}</h2>
          </section>

          <section className="surface-card p-5 sm:p-6" aria-labelledby="guest-weakness-heading" data-testid="guest-main-weakness">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--review)]">Main weakness</p>
            <h2 id="guest-weakness-heading" className="mt-1 text-lg font-semibold">{assessment.weakness.label}</h2>
            <p className="mt-2 text-sm leading-6 text-ink2">{assessment.weakness.why}</p>
          </section>

          <section className="surface-raised p-5 sm:p-6" aria-labelledby="guest-repair-heading" data-testid="guest-repair">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--speak)]">Fix this now</p>
            <h2 id="guest-repair-heading" className="mt-1 text-lg font-semibold">Repair the missing move</h2>
            <p className="mt-2 text-sm leading-6 text-ink2">{assessment.weakness.repairPrompt}</p>

            {assessment.sourceResponse && (
              <div className="guest-original-quote mt-4" data-testid="guest-original-move">
                <p className="guest-original-quote-label">
                  Your original move · round {assessment.sourceResponseIndex + 1}
                </p>
                {/* The learner's move is the artifact this screen exists to
                    improve: quoted in the house serif against a hairline, the
                    way the room sets speeches, not another UI box. */}
                <p className="guest-original-quote-text">{assessment.sourceResponse}</p>
              </div>
            )}

            {repairAssessment?.succeeded ? (
              <>
                {/* The accepted rewrite as a corrected proof: the learner's own
                    words in the same quoted-artifact shell as the original
                    above, with what changed against their original marked.
                    Only marked when the original exists to compare with. */}
                <div className="guest-original-quote guest-accepted-repair mt-4" data-testid="guest-accepted-repair">
                  <p className="guest-original-quote-label">Your improved version</p>
                  <p className="guest-original-quote-text">
                    {assessment.sourceResponse
                      ? changedWordsInRewrite(assessment.sourceResponse, repair.trim()).map((segment, index) =>
                          segment.changed ? <mark key={index}>{segment.text}</mark> : <span key={index}>{segment.text}</span>,
                        )
                      : repair.trim()}
                  </p>
                </div>
                <div
                  className="mt-4 rounded-lg border border-[var(--success)]/30 bg-[var(--success-soft)] p-3 text-sm leading-6 text-[var(--success)]"
                  role="status"
                  data-testid="guest-repair-feedback"
                >
                  {repairAssessment.feedback}
                </div>
              </>
            ) : (
              <>
                <label htmlFor="guest-repair-response" className="mt-4 block text-xs font-semibold uppercase tracking-[0.14em] text-ink3">
                  Your improved version
                </label>
                <textarea
                  id="guest-repair-response"
                  aria-describedby="guest-repair-count"
                  value={repair}
                  onChange={(event) => onAttemptChange({ response: event.target.value, submitted: false })}
                  rows={4}
                  placeholder="Rewrite the move here..."
                  maxLength={4000}
                  className="field mt-2 resize-none text-sm leading-6"
                />
                <p id="guest-repair-count" className="mt-1 text-xs text-ink3">
                  {repair.trim().length >= 12 ? "Ready to submit." : `${repair.trim().length}/12 minimum characters`}
                </p>
                {/* Only announce the threshold crossing, not every keystroke. */}
                <span className="sr-only" role="status">{repair.trim().length >= 12 ? "Ready to submit." : ""}</span>
                <button
                  type="button"
                  onClick={submitRepair}
                  disabled={repair.trim().length < 12}
                  className="btn btn-primary mt-3 w-full px-4 py-3 text-sm"
                >
                  Check my repair <span aria-hidden="true">→</span>
                </button>
                {repairAssessment && (
                  <div
                    className="mt-4 rounded-lg border border-[var(--review)]/30 bg-[var(--review-soft)] p-3 text-sm leading-6 text-[var(--review)]"
                    aria-live="polite"
                    data-testid="guest-repair-feedback"
                  >
                    {repairAssessment.feedback}
                  </div>
                )}
              </>
            )}
          </section>

          {/* The loop is only complete once the repair is deliberately retested.

              DELIBERATE, DOCUMENTED EXCEPTION to the disclosure policy
              (retestDisclosure.ts). The guest arena is a guided DEMONSTRATION
              of the loop, not a measurement, so it is deliberately not covered:

              - the retest happens in the same session, immediately, on the same
                device — there is no delayed, un-cued opportunity to protect;
              - its verdict comes from a local heuristic over the learner's own
                text (`assessGuestRetest`), not from the server's canonical
                detector, and it never touches the learner's skill ledger;
              - the copy already says what it is: "One observed instance. It is
                not a validated measure of ability - that needs repeated
                measurement, which an account provides."

              Hiding the skill here would make the demo incoherent without
              protecting a measurement that does not exist. The account path —
              the one that IS measured — is fully covered by the policy. */}
          {repairSucceeded ? (
            <section className="surface-card flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between" aria-labelledby="guest-retest-cta" data-testid="guest-retest-cta">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--speak)]">Last step</p>
                <h2 id="guest-retest-cta" className="mt-1 text-base font-semibold">Now prove it in a fresh debate</h2>
                <p className="mt-1 text-sm leading-6 text-ink3">
                  Argue one more round and we will check whether the repaired move actually shows up under debate conditions.
                </p>
              </div>
              <button type="button" onClick={onRetest} className="btn btn-primary shrink-0 px-4 py-2 text-sm">
                Retest this skill →
              </button>
            </section>
          ) : (
            <section className="surface-card p-5" aria-labelledby="guest-retest-waiting" data-testid="guest-retest-waiting">
              {/* Same card shell as the retest CTA, so the screen's final slot
                  reads as one step that is waiting, not a stray line floating
                  under the repair card. "Then", not "Now": the action is not
                  available yet, and the copy must not promise it. No button
                  until the repair is accepted. */}
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--speak)]">Last step</p>
              <h2 id="guest-retest-waiting" className="mt-1 text-base font-semibold">Then prove it in a fresh debate</h2>
              <p className="mt-1 text-sm leading-6 text-ink3">
                Repair the move above first - then you can retest it and see whether it held.
              </p>
            </section>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <button type="button" onClick={onRestart} className="btn btn-secondary px-4 py-3 text-sm">
              Start again
            </button>
            <Link href={SIGN_UP_PATH} onClick={onSignUp} className="btn btn-primary px-4 py-3 text-center text-sm">
              Create a free account
            </Link>
          </div>
          <p className="text-center text-xs leading-5 text-ink3">
            Guest mode is one practice on one device. An account keeps the weakness, repair and later retest connected so progress is measured over time instead of guessed from a single rep.
          </p>
        </main>
      </div>
    </div>
  );
}

function GuestRetest({
  motion,
  weaknessKind,
  weaknessLabel,
  repairText,
  repairSucceeded: repairSucceededFlag,
  attempt,
  onAttemptChange,
  onFinish,
  onBack,
}: {
  motion: GuestMotion;
  weaknessKind: GuestSkill;
  weaknessLabel: string;
  repairText: string;
  /** The real outcome of the repair drill, not a guess from its length. */
  repairSucceeded: boolean;
  attempt: { response: string; submitted: boolean };
  onAttemptChange: (attempt: { response: string; submitted: boolean }) => void;
  /** Finish the retest, reporting whether the repaired behaviour was observed. */
  onFinish: (demonstrated: boolean) => void;
  /** Go back to the result screen without answering the retest. */
  onBack: () => void;
}) {
  // A genuinely NEW challenge, not the round-3 pressure the learner has already
  // answered. Re-serving a seen prompt measures recall; an unseen one that
  // requires the same move is the only honest observation of transfer.
  const retestRound = motion.retest;
  const { response, submitted } = attempt;

  // The retest reads the REAL repair outcome. Guessing from the rewrite's
  // length would let a failed repair slide into "nothing to retest yet", and a
  // merely long repair into a demonstration it never earned.
  const repairSucceeded = repairText.trim().length >= 12 && repairSucceededFlag;
  const outcome = submitted
    ? assessGuestRetest(weaknessKind, repairSucceeded, response.trim(), retestRound.opponent)
    : null;

  return (
    <div className="app-shell app-shell-guest">
      <div className="app-main">
        <header className="app-topbar app-topbar-guest">
          <Brand />
          <Link href="/login" className="btn btn-secondary px-3 py-1.5 text-xs">
            Sign in
          </Link>
        </header>
        <main tabIndex={-1} id="main" className="app-content max-w-2xl">
          <PageHeader
            eyebrow="Deliberate retest"
            title="Now argue it again"
            description={`You repaired your ${weaknessLabel.toLowerCase()} move. Try it against a different objection.`}
            actions={<span className="pill">Guest retest</span>}
          />

          <section className="surface-card p-5 sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink3">The pressure round</p>
            <h2 className="mt-1 text-lg font-semibold">{motion.motion}</h2>
            <div className="mt-4">
              {/* The pressure round is quoted material, exactly as the room
                  sets the opponent's move: house serif against a hairline,
                  not a chat bubble. */}
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink3">Opponent</p>
              <blockquote className="room-quote room-quote-ai mt-2">{retestRound.opponent}</blockquote>
            </div>
            <p className="mt-4 text-sm text-ink2">{retestRound.prompt}</p>

            {!submitted ? (
              <>
                <label htmlFor="guest-retest-response" className="mt-4 block text-xs font-semibold uppercase tracking-[0.14em] text-ink3">
                  Your response
                </label>
                <textarea
                  id="guest-retest-response"
                  aria-describedby="guest-retest-count"
                  value={response}
                  onChange={(event) => onAttemptChange({ response: event.target.value, submitted: false })}
                  placeholder="Write 2-4 sentences..."
                  rows={5}
                  maxLength={4000}
                  className="field mt-2 resize-none text-sm leading-6"
                />
                <p id="guest-retest-count" className="mt-1 text-xs text-ink3">
                  {response.trim().length >= 12 ? "Ready to submit." : `${response.trim().length}/12 minimum characters`}
                </p>
                <span className="sr-only" role="status">{response.trim().length >= 12 ? "Ready to submit." : ""}</span>
                <button
                  type="button"
                  onClick={() => onAttemptChange({ response, submitted: true })}
                  disabled={response.trim().length < 12}
                  className="btn btn-primary mt-3 w-full px-4 py-3 text-sm"
                >
                  Send it <span aria-hidden="true">→</span>
                </button>
              </>
            ) : (
              <>
                {/* The verdict reads this response, so the screen shows it:
                    the learner's retest words quoted as the artifact, with one
                    verdict line that carries the move name. */}
                <div className="guest-original-quote mt-4" data-testid="guest-retest-quoted">
                  <p className="guest-original-quote-label">Your retest response</p>
                  <p className="guest-original-quote-text">{response.trim()}</p>
                </div>
                <div
                  className={`mt-4 rounded-lg border p-4 ${outcome?.demonstrated
                    ? "border-[var(--success)]/30 bg-[var(--success-soft)]"
                    : "border-[var(--review)]/30 bg-[var(--review-soft)]"}`}
                  aria-live="polite"
                  data-testid="guest-retest-outcome"
                >
                  <p className="text-sm font-semibold">{outcome?.headline}</p>
                  <p className="mt-1 text-sm leading-6 text-ink2">{outcome?.detail}</p>
                  <p className="mt-3 text-xs leading-5 text-ink3">
                    Guest retest is one observed instance in a single response — a surface text cue. It does not validate ability or show that learning transfers or lasts.
                  </p>
                  {!outcome?.demonstrated && (
                    <button
                      type="button"
                      className="btn btn-secondary mt-3 px-4 py-2 text-sm"
                      onClick={() => onAttemptChange({ response, submitted: false })}
                    >
                      Revise this response
                    </button>
                  )}
                </div>
              </>
            )}
          </section>

          <div className="grid gap-3 sm:grid-cols-2">
            {/* Finishing is only offered once the retest has an answer. Before
                that, "Finish" used to record an unanswered retest as "Not
                observed under pressure" — a verdict on writing that was never
                submitted, carried into the done screen and the signup summary. */}
            {submitted ? (
              <button
                type="button"
                onClick={() => onFinish(outcome?.demonstrated === true)}
                className="btn btn-secondary px-4 py-3 text-sm"
              >
                Finish guest practice
              </button>
            ) : (
              <button type="button" onClick={onBack} className="btn btn-secondary px-4 py-3 text-sm">
                Back to my result
              </button>
            )}
            <Link href={SIGN_UP_PATH} className="btn btn-primary px-4 py-3 text-center text-sm">
              Create a free account
            </Link>
          </div>
          <p className="text-center text-xs leading-5 text-ink3">
            An account measures the same move across many debates, with explicit sample sizes - so progress is observed rather than guessed from one rep.
          </p>
        </main>
      </div>
    </div>
  );
}

function GuestDone({
  weaknessLabel,
  repairText,
  repairSucceeded,
  demonstrated,
  onRestart,
}: {
  weaknessLabel: string;
  /** The learner's accepted rewrite, quoted so the receipt shows the work it closes. */
  repairText: string | null;
  repairSucceeded: boolean;
  demonstrated: boolean;
  onRestart: () => void;
}) {
  return (
    <div className="app-shell app-shell-guest">
      <div className="app-main">
        <header className="app-topbar app-topbar-guest">
          <Brand />
          <Link href="/login" className="btn btn-secondary px-3 py-1.5 text-xs">
            Sign in
          </Link>
        </header>
        <main tabIndex={-1} id="main" className="app-content max-w-2xl">
          <PageHeader
            eyebrow="Practice complete"
            title="One rep, fully closed"
            description="Debate, repair, retest — your practice was saved on this device."
            actions={<span className="pill">Guest mode</span>}
          />

          <section className="surface-card p-5 sm:p-6" aria-labelledby="guest-done-outcome" data-testid="guest-done">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink3">What happened</p>
            <h2 id="guest-done-outcome" className="mt-1 text-lg font-semibold">
              {demonstrated ? "Text cues detected" : "Not observed this round"}
            </h2>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-ink2">
              <li>
                <span className="font-semibold text-ink">Weakness:</span> {weaknessLabel}.
              </li>
              <li>
                <span className="font-semibold text-ink">Repair drill:</span>{" "}
                {repairSucceeded ? "demonstrated." : "attempted — worth another pass."}
              </li>
              <li>
                <span className="font-semibold text-ink">Retest:</span>{" "}
                {demonstrated
                  ? "the local check detected text cues for this move in one response, not proof of a sound answer or learning."
                  : "the local check did not detect the target cues. This does not establish that the move is absent."}
              </li>
            </ul>
            {/* The receipt quotes the work it closes: the repaired move in the
                learner's own words, the same serif artifact treatment. */}
            {repairText && (
              <div className="guest-original-quote mt-4" data-testid="guest-done-repair-quote">
                <p className="guest-original-quote-label">Your repaired move</p>
                <p className="guest-original-quote-text">{repairText}</p>
              </div>
            )}
            <p className="mt-3 text-xs leading-5 text-ink3">
              Guest practice checks surface text cues. Repetition alone does not validate ability, transfer or retention.
            </p>
          </section>

          <div className="grid gap-3 sm:grid-cols-2">
            <button type="button" onClick={onRestart} className="btn btn-secondary px-4 py-3 text-sm">
              Practice again
            </button>
            <Link href={SIGN_UP_PATH} className="btn btn-primary px-4 py-3 text-center text-sm">
              Create a free account
            </Link>
          </div>
          <p className="text-center text-xs leading-5 text-ink3">
            An account carries this rep over and measures the same move across many debates, with explicit sample
            sizes — so progress is observed rather than guessed from one rep.
          </p>
        </main>
      </div>
    </div>
  );
}

const LIVE_UNAVAILABLE_NOTICE =
  "The live opponent isn't available right now, so this practice uses a guided case on a sample motion. Nothing you write leaves this device.";

// Hydration is a one-way transition, not a changing storage subscription.
const subscribeToHydration = () => () => {};
const clientIsHydrated = () => true;
const serverIsHydrated = () => false;

export default function GuestArena({
  validation = null,
  live: liveMotion = null,
}: {
  /** Live judge-output validation for the guest surface, from the report the page loaded. */
  validation?: SurfaceValidation | null;
  /** Today's shared motion when the server offers the live AI opponent to guests. */
  live?: GuestLiveMotion | null;
} = {}) {
  const hydrated = useSyncExternalStore(subscribeToHydration, clientIsHydrated, serverIsHydrated);
  // Keep the server-rendered home for the first client render, then mount a
  // fresh session whose child round/repair state starts from the saved values.
  // The temporary home must never persist defaults over an existing practice.
  return <GuestArenaSession key={hydrated ? "restored" : "server"} canRestore={hydrated} validation={validation} liveMotion={liveMotion} />;
}

// The hydrated session, exported so the static-render tests can exercise the
// restored stages without pretending that the first render already hydrated.
export function GuestArenaSession({ canRestore, validation, liveMotion }: {
  canRestore: boolean;
  validation: SurfaceValidation | null;
  liveMotion: GuestLiveMotion | null;
}) {
  // Read the motion day before restoring state: the cache is invalidated per
  // motion day, so the day must be resolved first.
  const today = new Date().toISOString().slice(0, 10);
  const guidedMotion = guestMotionForDay(today);
  const [restored] = useState(() => restoreArena(today, canRestore));

  // Older snapshots can hold a failed repair attempt. Return that learner to
  // the result editor, preserving the draft, rather than unlocking a retest.
  const [stage, setStage] = useState<Stage>(() =>
    restored.repair && !restored.repair.succeeded && (restored.stage === "retest" || restored.stage === "done")
      ? "result"
      : restored.stage,
  );
  const previousStage = useRef(stage);
  useEffect(() => {
    if (previousStage.current === stage) return;
    previousStage.current = stage;
    // These are in-page steps rather than navigations. Carry keyboard and
    // screen-reader focus to the new heading, and don't enter the debate at
    // the scroll position of the start button on the previous screen.
    const heading = document.querySelector<HTMLElement>("#main h1");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [stage]);
  const [side, setSide] = useState<"for" | "against">(() => restored.side);
  const [responses, setResponses] = useState<string[]>(() => restored.responses);
  const [repair, setRepair] = useState<{ kind: GuestSkill; label: string; text: string; succeeded: boolean } | null>(() => restored.repair);
  const [repairAttempt, setRepairAttempt] = useState(() =>
    restored.repairAttempt ?? (restored.repair
      ? { response: restored.repair.text, submitted: true }
      : { response: "", submitted: false }),
  );
  const [retestDemonstrated, setRetestDemonstrated] = useState<boolean | null>(() => restored.retestDemonstrated);
  const [retestAttempt, setRetestAttempt] = useState(() => restored.retestAttempt ?? { response: "", submitted: false });
  const [responseDraft, setResponseDraft] = useState(() =>
    restored.stage === "debate" ? restored.responseDraft ?? null : null,
  );
  // Live is the default whenever the server offers it. A restored sprint keeps
  // its own mode (and transcript); a restored home re-reads today's offer.
  const [mode, setMode] = useState<GuestArenaMode>(() => {
    if (restored.stage !== "home" && restored.mode === "live" && restored.live) return "live";
    if (restored.stage !== "home") return "guided";
    if (!liveMotion) return "guided";
    return restored.mode ?? "live";
  });
  const [liveState, setLiveState] = useState<GuestLiveState | null>(() => {
    if (restored.stage !== "home" && restored.live) return restored.live;
    return liveMotion ? emptyGuestLiveState(liveMotion, restored.live?.persona) : null;
  });
  const [pending, setPending] = useState<GuestOpponentPending | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // One request per opponent slot at a time, even when an effect runs twice.
  const inflight = useRef<number | null>(null);

  const isLive = mode === "live" && liveState !== null;
  const motion = isLive && liveState ? buildLiveGuestMotion(liveState) : guidedMotion;

  // Persist every transition. Best effort like the signup carry-through:
  // private browsing may deny storage; the flow still finishes.
  useEffect(() => {
    if (!canRestore) return;
    try {
      window.sessionStorage.setItem(
        GUEST_ARENA_STORAGE_KEY,
        encodeGuestArenaProgress({
          version: 1,
          motionDate: today,
          stage,
          side,
          responses,
          repair,
          retestDemonstrated,
          retestAttempt,
          repairAttempt,
          ...(stage === "debate" && responseDraft ? { responseDraft } : {}),
          mode,
          ...(isLive && liveState ? { live: liveState } : {}),
        }),
      );
    } catch {
      // Storage unavailable — nothing cached, nothing broken.
    }
  }, [canRestore, today, stage, side, responses, repair, repairAttempt, retestDemonstrated, retestAttempt, responseDraft, mode, isLive, liveState]);

  function commitOpponent(index: number, text: string) {
    setLiveState((current) => {
      if (!current) return current;
      if (index >= GUEST_LIVE_ROUNDS) {
        // The retest challenge freezes once the learner has seen one.
        return current.retest === null ? { ...current, retest: text } : current;
      }
      if (current.opponents[index]) return current;
      const opponents = [...current.opponents];
      opponents[index] = text;
      return { ...current, opponents };
    });
  }

  function fallBackToGuided(message: string) {
    setMode("guided");
    setResponses([]);
    setRepairAttempt({ response: "", submitted: false });
    setResponseDraft(null);
    setNotice(message);
  }

  async function requestOpponent(index: number) {
    if (!liveState || inflight.current === index) return;
    inflight.current = index;
    setPending({ index, text: "", status: "loading" });
    const history = guestLiveHistory(liveState.opponents, responses, index - 1);
    try {
      const res = await fetch("/api/guest/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: index === 0 ? "application/json" : TURN_STREAM_ACCEPT },
        body: JSON.stringify({ side, persona: liveState.persona, history }),
      });
      const outcome = await readTurnResponse(res, {
        onDelta: (text) => setPending((current) => (current && current.index === index ? { ...current, text: current.text + text } : current)),
        onReset: () => setPending((current) => (current && current.index === index ? { ...current, text: "" } : current)),
      });
      const aiMessage = outcome?.body.aiMessage;
      if (!outcome || outcome.status >= 400 || !isGuestOpponentReply(aiMessage)) {
        const message = typeof outcome?.body.error === "string" ? outcome.body.error : undefined;
        throw Object.assign(new Error(message ?? "no reply"), { userMessage: message });
      }
      commitOpponent(index, aiMessage.trim());
      setPending(null);
    } catch (error) {
      const message = (error as { userMessage?: string }).userMessage;
      if (index === 0) {
        // Nothing has been written yet: switch the whole practice to the
        // guided case rather than make the learner wait on a dead opponent.
        setPending(null);
        fallBackToGuided(LIVE_UNAVAILABLE_NOTICE);
      } else if (index >= GUEST_LIVE_ROUNDS) {
        // The retest challenge is not worth a visible failure: use the
        // motion-independent one.
        setPending(null);
        commitOpponent(index, GUEST_LIVE_FALLBACK_RETEST);
      } else {
        setPending({ index, text: "", status: "error", message });
      }
    } finally {
      inflight.current = null;
    }
  }

  // The live sprint asks for exactly the opponent move it is missing: the
  // opening, the reply to the latest answer, or (after the third answer) the
  // retest's fresh challenge. Also resumes a reloaded tab.
  useEffect(() => {
    if (!isLive || !liveState || pending || inflight.current !== null) return;
    if (stage !== "debate" && stage !== "result") return;
    const next = Math.min(responses.length, GUEST_LIVE_ROUNDS);
    let slot: number | null = null;
    if (next < GUEST_LIVE_ROUNDS) {
      if (stage === "debate" && !liveState.opponents[next]) slot = next;
    } else if (liveState.retest === null) {
      slot = GUEST_LIVE_ROUNDS;
    }
    if (slot === null) return;
    // Scheduled, not called inline: the request updates state, and a cleared
    // timer means a double-run effect still sends exactly one request.
    const requested = slot;
    const timer = window.setTimeout(() => void requestOpponent(requested), 0);
    return () => window.clearTimeout(timer);
    // requestOpponent reads the current closure; the deps below are what decide the slot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, stage, responses.length, liveState?.opponents.length, liveState?.retest, pending]);

  function finishRetest(demonstrated: boolean) {
    saveGuestLoop(demonstrated ? "observed" : "not-observed");
  }

  /** Signing up from the result screen: carry the repair over, with no retest reading. */
  function saveBeforeRetest() {
    if (!repair) return;
    saveGuestLoop("not-run");
  }

  function saveGuestLoop(retestOutcome: GuestLoopSummary["retestOutcome"]) {
    // The completed loop is worth keeping: store a bounded summary for the
    // signup form so an account picks up where the guest left off. Best
    // effort — private browsing may deny storage; the flow still finishes.
    const assessment = assessGuestPractice(responses, motion.rounds.map((round) => round.opponent));
    // `demonstrated` is the RETEST reading (transfer under pressure), not the
    // drill reading. A successful repair that does not reappear under the new
    // challenge is a completed repair with unobserved transfer — it must not
    // be recorded as a failed repair. The two outcomes stay separate so the
    // carry-through never misreports a good drill as a bad one.
    const drillSucceeded = !!repair && repair.succeeded;
    const summary: GuestLoopSummary = {
      motion: motion.motion,
      weaknessKind: assessment.weakness.kind,
      weaknessLabel: assessment.weakness.label,
      repairState: !repair
        ? "needs_another_pass"
        : drillSucceeded
          ? "repair_demonstrated"
          : "partially_repaired",
      repairSucceeded: drillSucceeded,
      ...(repair?.text ? { repairText: repair.text.slice(0, 800) } : {}),
      retestOutcome,
      completedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(GUEST_LOOP_STORAGE_KEY, encodeGuestLoopSummary(summary));
    } catch {
      // Storage unavailable — nothing to carry through, nothing broken.
    }
  }

  /** A finished set of rounds marks today on the week row. Best effort, device-local. */
  function recordPracticeDay() {
    try {
      window.localStorage.setItem(GUEST_PRACTICE_DAYS_KEY, addGuestPracticeDay(window.localStorage.getItem(GUEST_PRACTICE_DAYS_KEY), today));
    } catch {
      // Storage unavailable — the week row simply stays empty.
    }
  }

  function freshLiveState(persona?: OpponentPersonaId): GuestLiveState | null {
    return liveMotion ? emptyGuestLiveState(liveMotion, persona ?? liveState?.persona) : null;
  }

  function restart() {
    try {
      window.sessionStorage.removeItem(GUEST_ARENA_STORAGE_KEY);
    } catch {
      // Storage unavailable — in-memory reset below is sufficient.
    }
    setStage("home");
    setResponses([]);
    setRepair(null);
    setRepairAttempt({ response: "", submitted: false });
    setRetestDemonstrated(null);
    setRetestAttempt({ response: "", submitted: false });
    setResponseDraft(null);
    setPending(null);
    setLiveState(freshLiveState());
    if (!liveMotion) setMode("guided");
  }

  function recordResponses(roundIndex: number, response: string) {
    setResponseDraft(null);
    setResponses((current) => {
      const next = [...current];
      next[roundIndex] = response;
      return next;
    });
  }

  const assessment = stage === "result" || stage === "retest"
    ? assessGuestPractice(responses, motion.rounds.map((round) => round.opponent))
    : null;

  if (stage === "debate") {
    return (
      <GuestDebate
        key={mode}
        motion={motion}
        side={side}
        rounds={motion.rounds}
        initialRound={Math.min(responses.length, motion.rounds.length - 1)}
        initialResponse={responses.length === motion.rounds.length ? responses[responses.length - 1] : undefined}
        initialDraft={responseDraft}
        onDraftChange={(roundIndex, text) => {
          setResponseDraft(text ? { round: roundIndex, text } : null);
        }}
        onRoundSubmit={recordResponses}
        onFinish={() => {
          setResponseDraft(null);
          recordPracticeDay();
          setStage("result");
        }}
        notice={mode === "guided" ? notice : null}
        live={
          isLive && liveState
            ? {
                pending,
                personaLabel: OPPONENT_PERSONA_LIST.find((p) => p.id === liveState.persona)?.label ?? "Balanced",
                onRetry: (index) => {
                  setPending(null);
                  void requestOpponent(index);
                },
                onGuided: (index) => {
                  setPending(null);
                  commitOpponent(index, GUEST_LIVE_FALLBACK_OPPONENT[index] ?? GUEST_LIVE_FALLBACK_RETEST);
                },
              }
            : undefined
        }
      />
    );
  }

  if (stage === "result" && assessment) {
    return (
      <GuestResult
        motion={motion}
        side={side}
        responses={responses}
        repairSucceeded={repair?.succeeded === true}
        attempt={repairAttempt}
        onAttemptChange={setRepairAttempt}
        validation={validation}
        onRepairSucceeded={(kind, label, text, succeeded) => {
          // A changed repair starts a new observation. Revisiting the same
          // result keeps the draft and any submitted feedback intact.
          if (!repair || repair.kind !== kind || repair.text !== text || repair.succeeded !== succeeded) {
            setRetestAttempt({ response: "", submitted: false });
            setRetestDemonstrated(null);
          }
          setRepair({ kind, label, text, succeeded });
        }}
        onRetest={() => {
          // Freeze the retest challenge before it is shown: a late-arriving
          // generated one must never replace text the learner is answering.
          if (isLive && liveState?.retest === null) commitOpponent(GUEST_LIVE_ROUNDS, GUEST_LIVE_FALLBACK_RETEST);
          setStage("retest");
        }}
        onSignUp={saveBeforeRetest}
        onRestart={restart}
      />
    );
  }

  if (stage === "retest" && repair) {
    return (
      <GuestRetest
        motion={motion}
        weaknessKind={repair.kind}
        weaknessLabel={repair.label}
        repairText={repair.text}
        repairSucceeded={repair.succeeded}
        attempt={retestAttempt}
        onAttemptChange={setRetestAttempt}
        onFinish={(demonstrated) => {
          setRetestDemonstrated(demonstrated);
          finishRetest(demonstrated);
          setStage("done");
        }}
        onBack={() => setStage("result")}
      />
    );
  }

  if (stage === "done" && repair) {
    return (
      <GuestDone
        weaknessLabel={repair.label}
        repairText={repair.text || null}
        repairSucceeded={repair.succeeded}
        demonstrated={retestDemonstrated === true}
        onRestart={restart}
      />
    );
  }

  return (
    <GuestHome
      motion={guidedMotion}
      today={today}
      live={{
        motion: liveMotion,
        mode: liveMotion ? mode : "guided",
        persona: liveState?.persona ?? "balanced",
        onPersona: (persona) => setLiveState((current) => (current ? { ...current, persona } : current)),
        onMode: (nextMode) => {
          setNotice(null);
          setMode(nextMode);
        },
        notice: mode === "guided" ? notice : null,
      }}
      onStart={(nextSide) => {
        setSide(nextSide);
        setResponses([]);
        setRepair(null);
        setRepairAttempt({ response: "", submitted: false });
        setRetestDemonstrated(null);
        setRetestAttempt({ response: "", submitted: false });
        setResponseDraft(null);
        setPending(null);
        setLiveState(freshLiveState());
        setStage("debate");
      }}
    />
  );
}
