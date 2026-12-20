"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ArgGraph } from "@/lib/argGraph";
import type { RepairTarget } from "@/lib/argumentRepair";
import { pickRepairTarget, repairSourceOwner, scoreRepair, type RepairScore, type RepairState } from "@/lib/argumentRepair";
import { changedWordsInRewrite } from "@/lib/wordDiff";
import { WEAKNESS_CONSEQUENCE, repairSuccessTransition } from "@/lib/retest";
import ValidationStatusLine from "./ValidationStatusLine";
import type { SurfaceValidation } from "@/lib/judgeValidation";
import { HELP_LEVEL_LABELS, type HelpContent, type HelpLevel } from "@/lib/repairHints";
import { trackEvent } from "@/lib/trackClientEvent";
import { clearDraft, loadDraft, saveDraft } from "@/lib/composerDraft";

interface RepairFeedback {
  state: RepairState;
  signals: string[];
  succeeded: boolean;
  feedback: string;
}

const REPAIR_STATE_LABEL: Record<RepairState, string> = {
  needs_another_pass: "Needs another pass",
  partially_repaired: "Partially repaired",
  repair_demonstrated: "Repair demonstrated",
};

interface ArgumentRepairProps {
  graph: ArgGraph;
  /** When present, the repair is scored server-side and remembered. */
  debateId?: string;
  /** Pre-picked target from the result snapshot (server-derived). */
  presetTarget?: RepairTarget | null;
  /** Live judge-output validation for this surface, from the report the page loaded. */
  validation?: SurfaceValidation | null;
  onCompleted?: (result: RepairFeedback) => void;
}

const subscribeToHydration = () => () => {};
const clientIsHydrated = () => true;
const serverIsHydrated = () => false;

export default function ArgumentRepair(props: ArgumentRepairProps) {
  const hydrated = useSyncExternalStore(subscribeToHydration, clientIsHydrated, serverIsHydrated);
  // Keep the server markup through hydration, then mount the editor with its
  // tab-local draft already available to the initial state initializer.
  return <ArgumentRepairContent key={hydrated ? "restored" : "server"} {...props} canRestore={hydrated} />;
}

function ArgumentRepairContent({
  graph,
  debateId,
  presetTarget,
  validation = null,
  onCompleted,
  canRestore,
}: ArgumentRepairProps & { canRestore: boolean }) {
  const target = presetTarget ?? pickRepairTarget(graph);
  // Match the server's debate + target-kind identity. The draft stays in this
  // tab only; a different debate or repair kind can never inherit it.
  const draftKey = debateId && target ? `repair:${debateId}:${target.kind}` : null;
  const [draft, setDraft] = useState(() => canRestore && draftKey ? loadDraft(draftKey) : "");
  const [result, setResult] = useState<RepairScore | null>(null);
  const [persisted, setPersisted] = useState<RepairFeedback | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [help, setHelp] = useState<HelpContent[]>([]);
  const [revealed, setRevealed] = useState<HelpLevel>(0);
  const [error, setError] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(!!debateId && !!target);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyRequest, setHistoryRequest] = useState(0);
  // A restored local draft is already edited work, so history cannot replace it.
  const draftEdited = useRef(Boolean(draft));
  const targetKind = target?.kind;
  const sourceText = target?.sourceText;

  useEffect(() => {
    if (!canRestore || !debateId || !targetKind) return;
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    async function restoreRepair() {
      try {
        const res = await fetch(`/api/solo/${debateId}/repair`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Repair history could not be loaded.");
        if (data.target?.kind !== targetKind || data.target?.sourceText !== sourceText) {
          throw new Error("The repair target has changed. Reload the result before continuing.");
        }
        if (!active) return;
        if (Array.isArray(data.help)) setHelp(data.help);
        // A retry must not replace a draft written after the first read failed.
        // Reading history never submits an attempt or marks a fresh success.
        if (data.latestAttempt && !draftEdited.current) {
          setDraft(data.latestAttempt.rewrite);
          setPersisted(data.latestAttempt);
          setRevealed(data.latestAttempt.helpLevel);
        }
        setHistoryError(null);
      } catch (err) {
        if (!active) return;
        setHistoryError(err instanceof Error && err.name !== "AbortError"
          ? err.message
          : "Repair history could not be loaded. You can retry or write a new version.");
      } finally {
        clearTimeout(timeout);
        if (active) setLoadingHistory(false);
      }
    }
    void restoreRepair();
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [canRestore, debateId, targetKind, sourceText, historyRequest]);

  if (!target) {
    // The repair exercise is the payoff of the result screen: vanishing
    // without explanation breaks the practice → repair loop. Say why there
    // is nothing to repair and where to go instead.
    return (
      <section
        className="repair-panel surface-card flex flex-col gap-3 p-5"
        aria-labelledby="repair-unavailable-title"
        data-testid="repair-unavailable"
      >
        <p className="repair-overline">One-minute repair</p>
        <h2 id="repair-unavailable-title" className="mt-1 text-xl font-semibold tracking-tight">
          No repair target this time
        </h2>
        <p className="max-w-xl text-sm leading-6 text-ink3">
          The debate did not produce a flagged move to rewrite — usually because
          there was too little assessed structure to pick from. Your score and
          analysis above still stand.
        </p>
        <p className="text-sm leading-6 text-ink3">
          Debate again to generate a fresh target, or open the full analysis to
          review what was observed.
        </p>
      </section>
    );
  }

  const sourceOwner = repairSourceOwner(target, graph);

  async function checkRepair() {
    if (submitting || loadingHistory) return;
    draftEdited.current = true;
    setPersisted(null);
    // With a debate id the server verdict is authoritative; showing the local
    // score first could flash "Repair demonstrated" and then contradict it.
    if (!debateId) {
      setResult(scoreRepair(target!, draft));
      return;
    }
    setResult(null);
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/solo/${debateId}/repair`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rewrite: draft, helpLevel: revealed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to record the repair. Your draft is still here — try again.");
      setPersisted({
        state: data.state,
        signals: data.signals,
        succeeded: data.succeeded,
        feedback: data.feedback,
      });
      // The server now owns this submitted version. Clear only the unsent
      // copy so a reload restores the saved verdict instead of a stale draft.
      if (draftKey) clearDraft(draftKey);
      if (Array.isArray(data.help)) setHelp(data.help);
      onCompleted?.(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record the repair.");
    } finally {
      setSubmitting(false);
    }
  }

  const shown = persisted ?? (result ? { ...result, succeeded: result.state === "repair_demonstrated", feedback: null } : null);

  return (
    <section
      className="repair-panel surface-card flex flex-col gap-4 p-5"
      aria-labelledby="repair-title"
      data-testid="repair-panel"
      data-repair-kind={target.kind}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="repair-overline">{target.practiceOnly ? "One-minute practice" : "One-minute repair"}</p>
          <h2 id="repair-title" className="mt-1 text-xl font-semibold tracking-tight">
            {target.practiceOnly ? "Practise one reasoning move" : "Repair the weak link"}
          </h2>
          <p className="mt-1 max-w-xl text-sm leading-6 text-ink3">
            {sourceOwner === "opponent"
              ? "Answer this one opposing move from your debate and get an explainable, skill-specific check. Your debate score never changes."
              : "Rewrite this one move of yours and get an explainable, skill-specific check. Your debate score never changes."}
          </p>
        </div>
        <span className="pill border-[var(--speak)]/30 bg-[var(--speak-soft)] text-[var(--speak)]">{target.label}</span>
      </div>

      <ValidationStatusLine validation={validation} testId="repair-validation-state" />

      <div className="repair-target" data-testid="repair-source">
        <p className="repair-target-label">From your debate · {sourceOwner === "opponent" ? "opponent's move" : "your move"}{typeof target.sourceRound === "number" ? ` · round ${target.sourceRound}` : ""}</p>
        {/* The quoted move is the artifact this screen exists to improve: set
            in the house serif as quoted material, the way the guest arena and
            the debate room set speeches, not another UI box. */}
        <p className="repair-target-text">“{target.sourceText}”</p>
      </div>

      {target.practiceOnly ? (
        <p className="text-sm leading-6 text-ink3">
          No clear weakness was flagged in this debate. This is optional practice,
          not evidence that the quoted move was weak.
        </p>
      ) : (
        <div>
          <p className="text-xs uppercase tracking-wide text-ink3">Why it weakened the argument</p>
          <p className="mt-1 text-sm leading-6 text-ink2" data-testid="repair-consequence">
            {WEAKNESS_CONSEQUENCE[target.kind] ?? "This move left an opening a careful opponent would use."}
          </p>
        </div>
      )}

      <div>
        <p className="text-sm font-semibold text-ink">{target.title}</p>
        <p className="mt-1 text-sm leading-6 text-ink3">{target.prompt}</p>
      </div>

      <textarea
        value={draft}
        onChange={(event) => {
          const next = event.target.value;
          draftEdited.current = true;
          if (draftKey) saveDraft(draftKey, next);
          setDraft(next);
          if (result) setResult(null);
          if (persisted) setPersisted(null);
        }}
        rows={4}
        disabled={submitting || loadingHistory}
        maxLength={2000}
        placeholder="Write your improved move here…"
        aria-label="Improved argument move"
        aria-describedby="repair-draft-count"
        className="field resize-none text-sm leading-6"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <span id="repair-draft-count" className="text-xs text-ink3">{draft.trim().length < 10 ? `${draft.trim().length}/10 minimum characters` : `${draft.trim().length} characters`} · practice only, score unchanged</span>
        {/* Announce only the threshold crossing, not every keystroke. */}
        <span className="sr-only" role="status">{draft.trim().length >= 10 ? "Ready to submit." : ""}</span>
        <button
          type="button"
          onClick={checkRepair}
          disabled={draft.trim().length < 10 || submitting || loadingHistory}
          className="btn btn-primary px-4 py-2 text-sm disabled:opacity-40"
          data-testid="submit-repair"
        >
          {submitting ? "Recording…" : persisted ? "Check this version" : "Submit repair"} <span aria-hidden="true">→</span>
        </button>
      </div>
      {loadingHistory && <p className="text-sm text-ink3" role="status">Loading saved repair and help…</p>}
      {historyError && (
        <div className="flex flex-wrap items-center gap-3" role="alert">
          <p className="text-sm text-[var(--bad)]">{historyError}</p>
          <button
            type="button"
            disabled={loadingHistory || submitting}
            onClick={() => {
              setLoadingHistory(true);
              setHistoryError(null);
              setHistoryRequest((request) => request + 1);
            }}
            className="btn btn-ghost px-3 py-2 text-sm"
          >
            Retry loading saved repair
          </button>
        </div>
      )}
      {error && <p className="text-sm text-[var(--bad)]" role="alert">{error}</p>}

      {help.length > 0 && !persisted?.succeeded && (
        <div className="repair-help" data-testid="repair-help">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink3">Help unlocked after your attempt</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {help.map((h) => (
              <button
                key={h.level}
                type="button"
                onClick={() => setRevealed((r) => (Math.max(r, h.level) as HelpLevel))}
                className="btn px-3 py-1 text-xs"
                data-testid={`reveal-help-${h.level}`}
                aria-expanded={revealed >= h.level}
              >
                {revealed >= h.level ? HELP_LEVEL_LABELS[h.level] : `Show ${HELP_LEVEL_LABELS[h.level].toLowerCase()}`}
              </button>
            ))}
          </div>
          {help.filter((h) => revealed >= h.level).map((h) => (
            <p key={h.level} className="mt-2 text-sm leading-6 text-ink2" data-testid={`help-text-${h.level}`}>
              <span className="font-semibold">{h.label}:</span> {h.text}
            </p>
          ))}
          <p className="mt-2 text-xs text-ink3">Using help is recorded with your attempt and the retest still measures you without it. Help level is practice context, not a score.</p>
        </div>
      )}

      {shown && (
        <div className="repair-result" role="status" aria-live="polite" data-testid="repair-feedback">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-semibold">{REPAIR_STATE_LABEL[shown.state]}</p>
            {persisted && <span className="text-xs text-ink3">Saved</span>}
          </div>
          {"feedback" in shown && shown.feedback && (
            <p className="mt-1 text-sm text-ink2">{shown.feedback}</p>
          )}
          {/* The learner's rewrite quoted back as a corrected proof: their own
              words with what changed against the original marked. Rendered for
              every scored attempt, not only successes — the comparison is the
              feedback. Only marked when the original exists to compare with. */}
          {sourceText && draft.trim() ? <RewriteDiff original={sourceText} rewrite={draft.trim()} /> : null}
          {shown.succeeded && (
            (() => {
              const transition = repairSuccessTransition(target.kind, target.label);
              return (
                <div className="mt-2 rounded-lg border border-[var(--success)]/30 bg-[var(--success-soft)] p-3" data-testid="repair-transition">
                  <p className="text-sm font-semibold text-[var(--success)]">{transition.headline}</p>
                  <p className="mt-1 text-xs leading-5 text-ink2">{transition.body}</p>
                </div>
              );
            })()
          )}
          <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-ink3">
            {shown.succeeded ? "What worked" : "What to add"}
          </p>
          <ul className="mt-1 list-inside list-disc text-xs leading-5 text-ink3">
            {shown.signals.filter((x) => !x.startsWith("help_level:")).map((signal) => <li key={signal}>{signal}</li>)}
          </ul>
          <p className="mt-2 text-xs text-ink3">This is formative practice feedback based on observable structure, not a revised debate score or a validated ability measure. The real test is whether you can use the same move later without the repair prompt.</p>
        </div>
      )}
    </section>
  );
}

/**
 * The learner's rewrite quoted back as a corrected proof: the same
 * quoted-artifact shell as the source move above, with the words that are not
 * part of the original marked. With no original there is nothing to compare
 * against, so the rewrite renders plain rather than inventing a difference.
 */
export function RewriteDiff({ original, rewrite }: { original: string; rewrite: string }) {
  return (
    <div className="repair-rewrite-quote" data-testid="repair-rewrite">
      <p className="repair-rewrite-quote-label">Your improved version</p>
      <p className="repair-rewrite-quote-text">
        {original
          ? changedWordsInRewrite(original, rewrite).map((segment, index) =>
              segment.changed ? <mark key={index}>{segment.text}</mark> : <span key={index}>{segment.text}</span>,
            )
          : rewrite}
      </p>
    </div>
  );
}

/** Compact CTA that scrolls to / focuses the repair exercise. */
export function FixThisNowButton({ onClick, debateId }: { onClick: () => void; debateId?: string }) {
  return (
    <button
      type="button"
      onClick={() => {
        // Funnel: "repair started" is the click on this CTA; completion is
        // recorded server-side when a rewrite is actually submitted. Both
        // carry the debate id for session-level measurement.
        trackEvent("repair_started", { debateId });
        onClick();
      }}
      className="btn btn-primary px-6 py-3 text-sm uppercase tracking-wide"
      data-testid="fix-this-now"
    >
      Fix this now <span aria-hidden="true">→</span>
    </button>
  );
}
