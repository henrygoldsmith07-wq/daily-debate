import Link from "next/link";
import AppShell from "@/components/AppShell";
import PageHeader from "@/components/PageHeader";
import { EVIDENCE_CLASS_LABELS } from "@/lib/argGraph";
import { experimentalSurfacesEnabled } from "@/lib/featureFlags";
import { loadJudgeValidation } from "@/lib/judgeValidationServer";
import type { SurfaceId, ValidationStatus } from "@/lib/judgeValidation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Trust & research",
  description:
    "How Daily Debate validates its judges: the human-rated corpus, published metrics, and how to rate debates yourself.",
};

const DESTINATIONS = [
  {
    href: "/benchmark",
    label: "Judge benchmark",
    description:
      "Live validation runs against a stratified fixture pack — agreement with expected winners, position-swap stability, and probe resistance.",
  },
  {
    href: "/metrics",
    label: "Corpus metrics",
    description:
      "Published evaluation numbers over the human-rated corpus. Every metric carries an evidence state; dashes mean not enough data yet.",
  },
  {
    href: "/rate",
    label: "Rate debates",
    description:
      "Blind-rate finished debates to grow the human corpus. Human consensus is the yardstick every judge is measured against.",
  },
];

const EVIDENCE_CLASSES = Object.entries(EVIDENCE_CLASS_LABELS) as Array<
  [keyof typeof EVIDENCE_CLASS_LABELS, { short: string; description: string }]
>;

const SURFACE_LABELS: Record<SurfaceId, string> = {
  "solo-training": "Solo training",
  repair: "Weak-link repair",
  "pvp-verdict": "PvP verdicts",
  guest: "Guest practice",
};

const STATUS_LABELS: Record<ValidationStatus, string> = {
  validated: "validated",
  provisional: "provisional",
  "gated-off": "gated off",
  unknown: "unknown",
};

export default function ResearchPage() {
  // Corpus validation tooling (benchmark, metrics, rating) is parked behind the
  // experimental-surfaces flag (default off) until the daily loop has real
  // weekly users; the pages themselves stay deployed and reachable by URL.
  const destinations = experimentalSurfacesEnabled() ? DESTINATIONS : [];
  // The same published benchmark artifact /metrics reads, reduced to what each
  // surface may claim today — so this page states the measured numbers itself
  // instead of only pointing at parked pages.
  const judge = loadJudgeValidation();
  const surfaces = (Object.keys(SURFACE_LABELS) as SurfaceId[]).map((id) => ({
    id,
    label: SURFACE_LABELS[id],
    ...judge.surfaces[id],
  }));
  return (
    <AppShell width="narrow">
      <PageHeader
        eyebrow="Trust & research"
        title="How the judging works — and how it is checked"
        description="Daily Debate uses different assessment paths for solo coaching and competitive judging. This page explains what each path does, the evidence classes used across the app, and the validation work behind competitive verdicts."
      />

      <section className="surface-card p-5 flex flex-col gap-3">
        <h2 className="text-sm font-semibold">Two assessment paths</h2>
        <p className="text-xs leading-5 text-ink3">
          <strong className="text-ink2">Solo practice:</strong> observable turn signals and persisted scores are
          recomputed by deterministic assessment code. AI generates coaching feedback and the next challenge, but its
          own numeric score is not treated as ground truth.
        </p>
        <p className="text-xs leading-5 text-ink3">
          <strong className="text-ink2">PvP judging:</strong> model judges contribute to the competitive verdict, so
          those results remain subject to the human-corpus, calibration and invariance checks linked below.
        </p>
      </section>

      <section className="surface-card p-5 flex flex-col gap-3" aria-labelledby="research-claims">
        <h2 id="research-claims" className="text-sm font-semibold">What each surface may claim today</h2>
        <p className="text-xs leading-5 text-ink3">
          Read from the published judge benchmark artifact
          {judge.runAt ? ` (run ${judge.runAt.slice(0, 10)})` : ""}
          {judge.stale
            ? ", which is stale — older than 14 days — so it is kept as evidence but cannot certify the current judge"
            : ""}
          . {judge.note}
        </p>
        <ul className="flex flex-col gap-3">
          {surfaces.map((surface) => (
            <li key={surface.id} className="rounded-xl border border-[var(--rule)] bg-[var(--surface-2)] p-3">
              <p className="text-sm font-medium">
                {surface.label}
                <span className="ml-2 text-xs font-normal text-ink3">{STATUS_LABELS[surface.status]}</span>
              </p>
              <p className="mt-1 text-xs leading-5 text-ink2">{surface.claim}</p>
              <p className="mt-1 text-xs leading-5 text-ink3">{surface.reason}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="surface-card p-5 flex flex-col gap-4">
        <h2 className="text-sm font-semibold">Evidence classes</h2>
        <p className="text-xs text-ink3">
          Every piece of evidence in an argument graph is tagged with one of four classes. The class signals how much
          weight a claim can bear — hover any tag in a debate to see the definition in place.
        </p>
        <ul className="flex flex-col gap-3">
          {EVIDENCE_CLASSES.map(([key, label]) => (
            <li key={key} className="rounded-xl border border-[var(--rule)] bg-[var(--surface-2)] p-3">
              <p className="text-sm font-medium">
                <span className="tabular text-ink3">[{label.short}]</span> {key}
              </p>
              <p className="mt-1 text-xs text-ink3">{label.description}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="surface-card p-5 flex flex-col gap-4">
        <h2 className="text-sm font-semibold">Validation &amp; metrics</h2>
        {destinations.length === 0 && (
          <p className="text-xs text-ink3">
            The corpus-validation surfaces (judge benchmark, corpus metrics, human rating) are parked while the
            daily product loop is being proven. They remain available at their usual addresses.
          </p>
        )}
        <ul className="flex flex-col gap-3">
          {destinations.map((d) => (
            <li key={d.href} className="rounded-xl border border-[var(--rule)] p-4 transition-colors hover:bg-[var(--surface-2)]">
              <Link href={d.href} className="flex flex-col gap-1">
                <span className="text-sm font-medium underline-offset-2 hover:underline">{d.label} →</span>
                <span className="text-xs text-ink3">{d.description}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="text-xs text-ink3">
          Uncertainty note: competitive per-debate agreement/confidence signals are provisional heuristics over judge
          behaviour. Calibrated quantities live in the corpus metrics above and only appear once enough human ratings
          exist.
        </p>
      </section>
    </AppShell>
  );
}
