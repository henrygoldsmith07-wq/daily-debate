import { POPULATION_TARGET_ITEMS, VALIDATION_STAGES, validationStageForCoverage } from "@/lib/corpus";
import AppShell from "@/components/AppShell";
import PageHeader from "@/components/PageHeader";
import { loadPublicCorpusMetrics } from "@/lib/publicCorpusMetrics";
import { loadJudgeValidation } from "@/lib/judgeValidationServer";
import { allowsCompetitiveClaims, type SurfaceId, type SurfaceValidation } from "@/lib/judgeValidation";
import { sharePreview } from "@/lib/sharePreview";

export const dynamic = "force-dynamic";

const METRICS_DESCRIPTION = "Published evaluation metrics for Daily Debate's human-rated debate corpus.";

export const metadata = {
  title: "Corpus metrics",
  description: METRICS_DESCRIPTION,
  ...sharePreview("Corpus metrics · Daily Debate", METRICS_DESCRIPTION, "/metrics"),
};

function fmt(g: { estimate: number | null; ciLower: number | null; ciUpper: number | null; n: number; state: string }): string {
  if (g.state === "insufficient" || g.estimate === null) return "—";
  return `${g.estimate}%`;
}

function ciStr(g: { estimate: number | null; ciLower: number | null; ciUpper: number | null; n: number }): string {
  if (g.ciLower === null || g.ciUpper === null) return `n=${g.n}`;
  return `${g.estimate}% CI [${g.ciLower}–${g.ciUpper}] · n=${g.n}`;
}

const SURFACE_LABELS: Record<SurfaceId, string> = {
  "solo-training": "Solo training",
  repair: "Weak-link repair",
  "pvp-verdict": "PvP verdicts",
  guest: "Guest practice",
};

/**
 * Status colours. `unknown` is deliberately styled like a blocked state, not
 * a neutral one: an unreadable benchmark is a hole in the evidence, and
 * rendering it as "fine" is exactly the failure this surface exists to stop.
 */
function statusStyle(s: SurfaceValidation): string {
  // Token-based, not hardcoded Tailwind palette: this app is dark-only
  // (layout.tsx pins `dark` on <html>), so `bg-emerald-100 text-emerald-900`
  // rendered near-black text on a near-black background — effectively
  // invisible. The shared success/review/danger soft+ink pairs carry the same
  // meaning in both themes.
  if (s.status === "validated") return "bg-[var(--success-soft)] text-[var(--success)]";
  if (s.status === "provisional") return "bg-[var(--review-soft)] text-[var(--review)]";
  return "bg-[var(--danger-soft)] text-[var(--danger)]";
}

export default async function MetricsPage() {
  // The corpus database can be unreachable (not configured, or down). The
  // house rule for trust surfaces is an honest unavailable state: never a
  // crash, and never zeros that read as measured.
  const m = await loadPublicCorpusMetrics().catch(() => null);
  if (!m) {
    return (
      <AppShell width="narrow">
        <PageHeader
          eyebrow="Trust & research"
          title="Corpus metrics"
          description="Every metric carries an evidence state (insufficient / early / reportable). Dashes mean not enough data."
        />
        <section className="surface-card p-5" role="status">
          <p className="text-sm text-ink3">
            Metrics are temporarily unavailable because the corpus database cannot be reached. No numbers are shown rather than ones that were never measured. Try again in a moment.
          </p>
        </section>
      </AppShell>
    );
  }
  const judge = loadJudgeValidation();
  const stage = validationStageForCoverage({
    itemsWithTwoPlusRatings: m.corpus.itemsWithTwoPlusRatings,
    itemsWithThreePlusRatings: m.corpus.itemsWithThreePlusRatings,
  });

  const targetPct = Math.min(100, Math.round((m.corpus.items / POPULATION_TARGET_ITEMS) * 100));

  return (
    <AppShell width="narrow">
      <PageHeader
        eyebrow="Trust & research"
        title="Corpus metrics"
        description="Every metric carries an evidence state (insufficient / early / reportable). Dashes mean not enough data."
      />

      <section className="surface-card flex flex-col gap-3 p-5">
        <h2 className="text-sm font-semibold">Campaign progress</h2>
        <p className="text-xs font-medium text-[var(--accent)]">{VALIDATION_STAGES[stage].label}</p>
        <p className="tabular text-xs text-ink3">
          {m.corpus.items} / {POPULATION_TARGET_ITEMS} debates · {m.corpus.itemsWithTwoPlusRatings} with ≥2 ratings · {m.corpus.itemsWithThreePlusRatings} with ≥3
        </p>
        <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
          <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${targetPct}%` }} />
        </div>
      </section>

      <section className="surface-card p-5" aria-labelledby="hv-heading">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="hv-heading" className="text-sm font-semibold">Human validation status</h2>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
              m.humanValidation.groundTruth.ready
                ? "bg-[var(--success-soft)] text-[var(--success)]"
                : "bg-[var(--review-soft)] text-[var(--review)]"
            }`}
          >
            {m.humanValidation.groundTruth.ready ? "pilot consensus gate met" : "pilot consensus gate pending"}
          </span>
        </div>
        <p className="mt-1 text-xs text-ink3">
          {m.humanValidation.consensusReadyItems} consensus-ready items · {m.humanValidation.unresolvedDisagreements} unresolved
          disagreements · mean winner κ {m.humanValidation.meanWinnerKappa ?? "—"} · score-gap dispersion (mean SD){" "}
          {m.humanValidation.meanScoreGapDispersion ?? "—"} · mean confidence {m.humanValidation.meanRaterConfidence ?? "—"}
        </p>
        <p className="mt-2 text-xs text-ink3">
          Pilot consensus is not external validity. Stage 2 requires 500 debates with ≥3 independent ratings; Stage 3 requires 1,000+ with ≥3 and balanced coverage.
        </p>
        <p className="mt-1 text-xs text-ink3">
          {m.corpus.itemsWithTwoPlusRatings} independently rated (≥2) · {m.corpus.adjudicatedItems} adjudicated ·{" "}
          {m.corpus.correctedRatings} corrected (audited) · presentation balance{" "}
          {m.corpus.presentation.balance ?? "—"} (A-first {m.corpus.presentation.firstA} / B-first{" "}
          {m.corpus.presentation.firstB}
          {m.corpus.presentation.unknown ? ` / unknown ${m.corpus.presentation.unknown}` : ""})
        </p>
        {!m.humanValidation.groundTruth.ready && (
          <p className="mt-1 text-xs text-[var(--review)]">
            Judge-vs-human numbers below are provisional until: {m.humanValidation.groundTruth.reasons.join("; ")}.
          </p>
        )}
      </section>

      <section className="surface-card p-5" aria-labelledby="jv-heading">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="jv-heading" className="text-sm font-semibold">What each surface may claim</h2>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${judge.source === "ok" ? "bg-[var(--review-soft)] text-[var(--review)]" : "bg-[var(--danger-soft)] text-[var(--danger)]"}`}>
            {judge.source === "ok" ? (judge.stale ? "benchmark stale" : "benchmark current") : `benchmark ${judge.source}`}
          </span>
        </div>
        <p className="mt-1 text-xs text-ink3">
          Derived from the published judge benchmark artifact
          {judge.runAt ? ` (run ${judge.runAt})` : ""}. {judge.note}
        </p>

        <div className="mt-3">
          {(Object.keys(SURFACE_LABELS) as SurfaceId[]).map((id) => {
            const s = judge.surfaces[id];
            return (
              <div key={id} className="border-t border-[var(--rule)] py-3 first:border-0">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-medium">{SURFACE_LABELS[id]}</p>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusStyle(s)}`}>{s.status}</span>
                </div>
                <p className="mt-1 text-xs text-ink2">{s.claim}</p>
                <p className="mt-1 text-xs text-ink3">{s.reason}</p>
                {!allowsCompetitiveClaims(s) && id === "pvp-verdict" && (
                  <p className="mt-1 text-xs font-medium text-[var(--danger)]">
                    Competitive claims are withheld: only a model that cleared every gate unlocks result framing.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="surface-card p-5">
        <h2 className="text-sm font-semibold">Judge quality</h2>
        <div className="mt-2">
          {[
            { label: "Human consensus (unanimous)", metric: m.humanConsensusUnanimous },
            { label: "Judge vs consensus agreement", metric: m.judgeVsConsensus },
            { label: "Close-debate accuracy", metric: m.closeDebateAccuracy },
            { label: "Position-swap stability", metric: m.positionSwapStability },
            { label: "Citation-flag rate", metric: m.citationFlagRate },
          ].map((row) => (
            <div key={row.label} className="border-t border-[var(--rule)] py-3 first:border-0">
              <div className="flex items-baseline justify-between">
                <p className="text-sm font-medium">{row.label}</p>
                <span className={`tabular text-lg font-semibold ${row.metric.state === "reportable" ? "" : row.metric.state === "early" ? "opacity-60" : "opacity-30"}`}>
                  {fmt(row.metric)}
                </span>
              </div>
              <p className="text-xs text-ink3">{ciStr(row.metric)} · {row.metric.state}</p>
            </div>
          ))}
          <div className="border-t border-[var(--rule)] py-3">
            <div className="flex items-baseline justify-between">
              <p className="text-sm font-medium">Calibration error (ECE)</p>
              <span className="tabular text-lg font-semibold">{m.calibrationError === null ? "—" : m.calibrationError.toFixed(2)}</span>
            </div>
          </div>
        </div>
      </section>
    </AppShell>
  );
}
