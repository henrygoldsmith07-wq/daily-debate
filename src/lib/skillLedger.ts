// Longitudinal skill ledger — turns scored debates into a per-user metric
// trajectory so improvement claims become measurable ("rebuttal coverage
// 54% -> 78% after N debates") instead of anecdotal.
//
// Every metric derives deterministically from the stored observable
// assessment (same inputs the judge/scorer sees): no model opinion, no
// self-report. Pure functions throughout — the API route only fetches rows.

import type { ArgGraph } from "./argGraph";
import { claimNodesOwnedBy, substantiveNodesOwnedBy } from "./argGraph";
import type { ObservableAssessment } from "./observableAssessment";
import { graphFromTurn, mergeAssessmentGraphs, assessArgumentGraph } from "./observableAssessment";
import { fitLinear } from "./debateEvaluation";
import { scoreRebuttalQuality } from "./argumentEvaluation";
import { isKnownSource } from "./citationVerifier";
import { rebuttalCoverageFor, unansweredOpportunitiesBy } from "./opportunity";
import type { AssignedRepairRetest } from "./repairRetest";
import type { TrainingSummary } from "./types";

export type MetricKey =
  | "unsupportedClaimRate"
  | "rebuttalCoverage"
  | "rebuttalTargeting"
  | "evidenceGrounding"
  | "droppedArguments"
  | "contradictions"
  | "impactHandling"
  | "steelmanQuality"
  | "fallacyRate"
  | "causalOverclaims"
  | "fakePrecisionHits"
  | "uncitedEvidenceRate"
  | "clarity";

export const METRIC_KEYS: MetricKey[] = [
  "unsupportedClaimRate",
  "rebuttalCoverage",
  "rebuttalTargeting",
  "evidenceGrounding",
  "droppedArguments",
  "contradictions",
  "impactHandling",
  "steelmanQuality",
  "fallacyRate",
  "causalOverclaims",
  "fakePrecisionHits",
  "uncitedEvidenceRate",
  "clarity",
];

/** true = higher is better. Counts (dropped/contradictions/overclaims/hits/rates-of-bad) are lower-better. */
export const HIGHER_IS_BETTER: Record<MetricKey, boolean> = {
  unsupportedClaimRate: false,
  rebuttalCoverage: true,
  rebuttalTargeting: true,
  evidenceGrounding: true,
  droppedArguments: false,
  contradictions: false,
  impactHandling: true,
  steelmanQuality: true,
  fallacyRate: false,
  causalOverclaims: false,
  fakePrecisionHits: false,
  uncitedEvidenceRate: false,
  clarity: true,
};

export const METRIC_LABELS: Record<MetricKey, string> = {
  unsupportedClaimRate: "Unsupported claims per claim",
  rebuttalCoverage: "Rebuttal coverage",
  rebuttalTargeting: "Rebuttal targeting quality",
  evidenceGrounding: "Evidence grounding",
  droppedArguments: "Dropped arguments",
  contradictions: "Self-contradictions",
  impactHandling: "Impact handling",
  steelmanQuality: "Steelmanning",
  fallacyRate: "Fallacy frequency",
  causalOverclaims: "Causal overclaims",
  fakePrecisionHits: "Fake-precision figures",
  uncitedEvidenceRate: "Cited evidence lacking citations",
  clarity: "Engagement coverage (turn projection)",
};

export interface SkillMetricPoint {
  debateId: string;
  completedAt: string;
  /** Topic identity is carried so transfer/retest logic can require new context. */
  topicId?: string | null;
  /** Explicit repair assignment this debate was intended to transfer-test. */
  repairRetest?: AssignedRepairRetest | null;
  /** Delivery/timing observations are kept separate from argument-skill metrics. */
  training?: TrainingSummary | null;
  metrics: Record<MetricKey, number | null>;
  /**
   * Debate-level opportunity counts used to decide whether a later debate
   * genuinely tested a repaired skill. Optional for legacy/fixture points.
   */
  opportunities?: { majorClaims: number; opponentMoves: number };
  /** Node IDs that contributed to each metric (evidence trail for explainability) */
  evidence?: Partial<Record<MetricKey, string[]>>;
  /**
   * Exact-trail extras: nodes that were excluded by a metric's scope (e.g.
   * eligible rebuttal opportunities the side left unanswered). Keys are
   * metric names with a suffix so they can never collide with `metrics`.
   */
  unmatched?: { [K in `${MetricKey}Unmatched`]: string[] } extends never ? never : Partial<Record<string, string[]>>;
}

function round3(v: number | null): number | null {
  return v === null ? null : Math.round(v * 1000) / 1000;
}

/**
 * Extract one ledger point from a debate's merged observable assessment.
 * `owner` selects the user's side; `clarity` may be supplied from turn-level
 * display scores when available.
 */
export function extractSkillPoint(
  debateId: string,
  completedAt: string,
  assessment: ObservableAssessment,
  owner: ArgGraph["nodes"][number]["owner"] = "a",
  clarity10?: number | null,
): SkillMetricPoint {
  const g: ArgGraph = assessment.graph;

  // ── Side-local selection ────────────────────────────────────────────────
  // Every metric MUST be computed from nodes owned by the user. Mixing in
  // opponent nodes contaminates the profile (a terrible AI opponent would
  // make a good debater look worse).

  const mine = substantiveNodesOwnedBy(g, owner);
  const myIds = new Set(mine.map((n) => n.id));
  const myNodeIds = new Set(g.nodes.filter((n) => n.owner === owner).map((n) => n.id));
  const myNodeCount = myNodeIds.size;
  const myClaims = claimNodesOwnedBy(g, owner);
  const myEvidence = g.nodes.filter((n) => n.kind === "evidence" && n.owner === owner);

  // Unsupported claims: intersect the graph's unsupported list with MY claim IDs
  const unsupportedSet = new Set(g.evidenceStats.unsupportedClaimIds);
  const myUnsupported = [...myIds].filter((id) => unsupportedSet.has(id)).length;
  const myClaimsCount = myClaims.length;

  // Rebuttal coverage: the CANONICAL opportunity metric shared with rewards
  // (answered eligible opponent moves / eligible opponent moves). Last-round
  // moves with no later user turn are not opportunities; self/future/dangling
  // targets are not answers. Trails below are exact.
  const coverage = rebuttalCoverageFor(g, owner);
  // Rebuttal targeting quality (renamed, was mislabelled "coverage"): share
  // of the user's own rebuttals that target a real node. A distinct,
  // narrower signal kept for continuity, not conflated with coverage.
  const rbq = scoreRebuttalQuality(g, owner);

  // Evidence grounding: filter cited/strong nodes to MY evidence only
  const myCitedStrength = myEvidence.filter(
    (n) => n.evidenceStrength === "cited" || n.evidenceStrength === "strong"
  );
  const myGrounded = myCitedStrength.filter(
    (n) => (n.citations ?? []).some((c) => isKnownSource(c.sourceName))
  ).length;
  const myUncited = myCitedStrength.filter(
    (n) => !(n.citations ?? []).some((c) => isKnownSource(c.sourceName))
  );
  // Uncited evidence: computed DIRECTLY from user-owned cited/strong nodes
  // missing a valid citation — no whole-graph proportional attribution, so
  // opponent citation errors can never move this metric.

  // Engine reports keyed by side; user's column depends on debate format.
  // Solo debates: user = "a", AI = "ai"/"b". PvP: user could be either side.
  const engineSide = assessment.engine?.[owner as "a" | "b"] ?? assessment.engine?.a;

  const impactValue =
    assessment.impactComparison && typeof assessment.impactComparison.value === "object"
      ? ((assessment.impactComparison.value as unknown as Record<string, number | null>)[owner] ?? null)
      : null;

  // The side's rebuttal failure: the CANONICAL unanswered-opportunity set —
  // identical nodes to the coverage reading's unmatchedIds, so the ledger's
  // droppedArguments can never disagree with its own rebuttalCoverage.
  const unansweredNodes = unansweredOpportunitiesBy(g, owner);

  const metrics: Record<MetricKey, number | null> = {
    unsupportedClaimRate: round3(myClaimsCount > 0 ? Math.min(1, myUnsupported / myClaimsCount) : null),
    rebuttalCoverage: round3(coverage.value),
    rebuttalTargeting: rbq ? round3(rbq.coverage) : null,
    evidenceGrounding: round3(myCitedStrength.length > 0 ? myGrounded / myCitedStrength.length : null),
    // Opponent arguments this side left unanswered (canonical structural set,
    // not judge-supplied dropped rows).
    droppedArguments: unansweredNodes.length,
    contradictions: g.contradictions.filter((c) => c.owner === owner).length,
    impactHandling:
      impactValue === null || impactValue === undefined ? null : round3(Math.max(0, Math.min(1, impactValue))),
    steelmanQuality: engineSide?.steelmanQuality ? round3(engineSide.steelmanQuality.score) : null,
    fallacyRate: myNodeCount > 0
      // Numerator and denominator share one scope (ALL own nodes, the exact
      // set the detector scans): a counted fallacy always has its move
      // present in the denominator. Same definition as the reward logic
      // reading, so progress and rewards cannot disagree on fallacies.
      ? round3(g.fallacies.filter((f) => myNodeIds.has(f.nodeId)).length / myNodeCount)
      : null,
    causalOverclaims: engineSide?.causalOverclaims ?? null,
    fakePrecisionHits: engineSide?.unsourcedPrecisionHits ?? null,
    uncitedEvidenceRate: myCitedStrength.length > 0
      ? round3(myUncited.length / myCitedStrength.length)
      : null,
    clarity: clarity10 != null ? round3(Math.max(0, Math.min(1, clarity10 / 10))) : null,
  };

  // Evidence trail: which nodes contributed to each metric (explainability).
  // Rule: the trail references EXACTLY the nodes used in the calculation.
  const fallacyNodeIds = g.fallacies.filter((f) => myNodeIds.has(f.nodeId)).map((f) => f.nodeId);
  const droppedIds = unansweredNodes.map((n) => n.id);
  const contradictionIds = g.contradictions.filter((c) => c.owner === owner).map((_: unknown, i: number) => `contradiction-${i}`);
  const overclaimNodes = engineSide && (engineSide.causalOverclaims ?? 0) > 0
    ? mine.map((n) => n.id)
    : [];
  const precisionNodes = engineSide && (engineSide.unsourcedPrecisionHits ?? 0) > 0
    ? mine.map((n) => n.id)
    : [];

  const evidence = {
    unsupportedClaimRate: g.evidenceStats.unsupportedClaimIds.filter((id: string) => myIds.has(id)),
    // Exact trail: the eligible opportunities the coverage reading used…
    rebuttalCoverage: coverage.eligibleIds,
    // …and, where the coverage was imperfect, the ones that went unanswered.
    // A full-coverage point lists only its (answered) opportunities.
    rebuttalCoverageUnmatched: coverage.unmatchedIds,
    // The user's own rebuttals evaluated for targeting discipline.
    rebuttalTargeting: rbq ? g.nodes.filter((n) => n.kind === "rebuttal" && n.owner === owner).map((n) => n.id) : [],
    evidenceGrounding: myCitedStrength.map((n) => n.id),
    droppedArguments: droppedIds,
    contradictions: contradictionIds,
    impactHandling: assessment.impactComparison ? ["impact-comparison"] : [],
    steelmanQuality: engineSide?.steelmanQuality ? ["engine-steelman"] : [],
    fallacyRate: fallacyNodeIds,
    causalOverclaims: overclaimNodes,
    fakePrecisionHits: precisionNodes,
    uncitedEvidenceRate: myUncited.map((n) => n.id),
    clarity: clarity10 != null ? ["turn-display-scores"] : [],
  };

  return {
    debateId,
    completedAt,
    metrics,
    opportunities: {
      majorClaims: myClaimsCount,
      opponentMoves: coverage.opportunities,
    },
    evidence,
    unmatched: { rebuttalCoverageUnmatched: coverage.unmatchedIds },
  };
}

export interface MetricTrajectory {
  metric: MetricKey;
  n: number;
  first: number | null;
  last: number | null;
  /** last-window minus first-window (signed by raw value; see HIGHER_IS_BETTER) */
  delta: number | null;
  /** least-squares slope per debate index */
  slopePerDebate: number | null;
  /** delta in "goodness" terms (positive = improved) */
  goodnessDelta: number | null;
  improved: boolean | null;
  series: Array<{ at: string; value: number | null }>;
}

const WINDOW = 5;
/** Goodness change below this is noise: neither an improvement nor a regression. */
const IMPROVEMENT_NOISE_FLOOR = 0.02;

export function trajectoryFor(points: SkillMetricPoint[], metric: MetricKey): MetricTrajectory {
  const series = points.map((p) => ({ at: p.completedAt, value: p.metrics[metric] }));
  if (points.length < 2) {
    return { metric, n: points.length, first: null, last: null, delta: null, slopePerDebate: null, goodnessDelta: null, improved: null, series };
  }
  const w = Math.min(WINDOW, Math.floor(points.length / 2));
  const head = points.slice(0, w).map((p) => p.metrics[metric]).filter((v): v is number => v !== null);
  const tail = points.slice(-w).map((p) => p.metrics[metric]).filter((v): v is number => v !== null);
  const first = head.length ? +(head.reduce((s, v) => s + v, 0) / head.length).toFixed(3) : null;
  const last = tail.length ? +(tail.reduce((s, v) => s + v, 0) / tail.length).toFixed(3) : null;
  const delta = first !== null && last !== null ? +(last - first).toFixed(3) : null;
  const good = delta === null ? null : +(delta * (HIGHER_IS_BETTER[metric] ? 1 : -1)).toFixed(3);

  const paired = points.map((p, i) => ({ i, v: p.metrics[metric] })).filter((x): x is { i: number; v: number } => x.v !== null);
  let slope: number | null = null;
  if (paired.length >= 3) {
    const fit = fitLinear(paired.map((p) => p.i), paired.map((p) => p.v));
    slope = +(fit.slope * (HIGHER_IS_BETTER[metric] ? 1 : -1)).toFixed(4); // goodness slope
  }

  return {
    metric,
    n: points.length,
    first,
    last,
    delta,
    slopePerDebate: slope,
    goodnessDelta: good,
    improved: good === null ? null : good > IMPROVEMENT_NOISE_FLOOR,
    series,
  };
}

export interface SkillLedger {
  debates: number;
  trajectories: Record<MetricKey, MetricTrajectory>;
  /** Metrics with a positive, above-noise goodness delta. */
  improvements: MetricKey[];
  regressions: MetricKey[];
  /** Fixed deterministic reference opponent, derived once from a canonical debate. */
  benchmarkBaseline: SkillMetricPoint["metrics"] | null;
  versusBaseline: Partial<Record<MetricKey, number | null>>;
  minimumForClaims: number;
}

let baselineCache: SkillMetricPoint["metrics"] | null = null;

/** Deterministic reference opponent: a canonical balanced debate, scored by the same pipeline. */
export function getBenchmarkBaseline(): SkillMetricPoint["metrics"] {
  if (baselineCache) return baselineCache;
  const rounds = [
    { u: "Small classes raise outcomes per Tennessee STAR.", o: "STAR gains faded and scaling lowers teacher quality." },
    { u: "Pew polling shows parents prefer smaller classes.", o: "Brookings finds tutoring outperforms per dollar." },
  ];
  const graphs = rounds.map((r, i) =>
    graphFromTurn({ userMessage: r.u, opponentMessage: r.o, round: i + 1 }),
  );
  const assessment = assessArgumentGraph(mergeAssessmentGraphs(graphs), {
    sideA: "a",
    sideB: "b",
    extractionSource: "deterministic",
    labelA: "Benchmark",
    labelB: "Opponent",
  });
  baselineCache = extractSkillPoint("benchmark", "", assessment, "a").metrics;
  return baselineCache;
}

export function buildSkillLedger(
  points: SkillMetricPoint[],
  opts: { minimumForClaims?: number; includeBaseline?: boolean } = {},
): SkillLedger {
  const minimumForClaims = opts.minimumForClaims ?? 10;
  const trajectories = Object.fromEntries(METRIC_KEYS.map((k) => [k, trajectoryFor(points, k)])) as Record<
    MetricKey,
    MetricTrajectory
  >;
  const improvements = METRIC_KEYS.filter((k) => trajectories[k].improved === true);
  // `improved === false` also covers flat metrics (goodness delta 0) and tiny
  // positive deltas below the noise floor; only a negative delta past the
  // floor is a regression. Otherwise unchanged skills get reported as
  // weaknesses in the DNA headline and the post-debate coach prompt.
  const regressions = METRIC_KEYS.filter((k) => {
    const good = trajectories[k].goodnessDelta;
    return good !== null && good < -IMPROVEMENT_NOISE_FLOOR;
  });

  let benchmarkBaseline: SkillMetricPoint["metrics"] | null = null;
  let versusBaseline: Partial<Record<MetricKey, number | null>> = {};
  if (opts.includeBaseline !== false && points.length) {
    try {
      benchmarkBaseline = getBenchmarkBaseline();
      versusBaseline = Object.fromEntries(
        METRIC_KEYS.map((k) => {
          const mine = points[points.length - 1].metrics[k];
          const base = benchmarkBaseline?.[k];
          if (mine === null || base === null || mine === undefined || base === undefined) return [k, null];
          const d = +(mine - base).toFixed(3);
          return [k, HIGHER_IS_BETTER[k] ? d : -d]; // positive = better than benchmark
        }),
      );
    } catch {
      benchmarkBaseline = null;
    }
  }

  return { debates: points.length, trajectories, improvements, regressions, benchmarkBaseline, versusBaseline, minimumForClaims };
}
