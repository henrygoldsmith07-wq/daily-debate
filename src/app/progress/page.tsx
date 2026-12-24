import Link from "next/link";
import { createServiceClient } from "@/lib/backend/server";
import { METRIC_KEYS, METRIC_LABELS, HIGHER_IS_BETTER } from "@/lib/skillLedger";
import { buildProgressSummary } from "@/lib/progressSummary";
import { bestWorstTopics } from "@/lib/topicInsights";
import {
  buildTrainingProgress,
  MIN_MODE_TREND_DEBATES,
  MIN_MODE_TREND_TURNS,
  type ModeTrainingProgress,
} from "@/lib/trainingProgress";
import { DEBATE_MODES, type DebateModeId } from "@/lib/debateModes";
import { buildCoachingGoal, focusUnavailableHeading } from "@/lib/coachingGoal";
import AppShell from "@/components/AppShell";
import SignedOut from "@/components/SignedOut";
import PageHeader from "@/components/PageHeader";
import CoachToday from "@/components/CoachToday";
import WeeklyLoopPanel from "@/components/WeeklyLoopPanel";
import LoopChainPanel from "@/components/LoopChainPanel";
import { loadLoopChain } from "@/lib/loopChainServer";
import { loadWeeklyLoop } from "@/lib/weeklyLoopServer";
import PageViewEvent from "@/components/PageViewEvent";
import { computeLoopStatuses, type DrillAssignmentLite, type LoopStage } from "@/lib/coachLoop";
import { loadCoachingContext } from "@/lib/coachingContextServer";
import { getCurrentUser } from "@/lib/currentViewer";
import { getTodayTopic } from "@/lib/dailyTopic";
import { buildJourneyInputsForUser } from "@/lib/skillJourneyServer";
import { buildSkillJourney, buildRecentlyImproved, journeyObservationsFor } from "@/lib/skillJourney";
import { buildMilestones } from "@/lib/milestones";
import { buildLearnerModel, CLAIM_KIND_LABEL } from "@/lib/learnerModel";
import { EVIDENCE_LEVEL_LABEL } from "@/lib/skillTaxonomy";
import { FORMATIVE_STATE_LABELS } from "@/lib/retest";
import { skillsUnderTest } from "@/lib/retestDisclosure";

export const dynamic = "force-dynamic";

export const metadata = { title: "Your progress" };

function fmt(v: number | null | undefined, pctLike: boolean): string {
  if (v === null || v === undefined) return "—";
  return pctLike ? `${Math.round(v * 100)}%` : String(v);
}

const PCT_LIKE = new Set(["unsupportedClaimRate", "rebuttalCoverage", "rebuttalTargeting", "evidenceGrounding", "impactHandling", "steelmanQuality", "fallacyRate", "uncitedEvidenceRate", "clarity"]);

const TREND_GLYPH: Record<string, { glyph: string; tone: string }> = {
  up: { glyph: "↑", tone: "text-[var(--success)]" },
  down: { glyph: "↓", tone: "text-[var(--bad)]" },
  flat: { glyph: "→", tone: "text-ink3" },
  "no-data": { glyph: "·", tone: "text-ink3" },
};

const LOOP_STAGE_ORDER: LoopStage[] = [
  "detected",
  "practised",
  "improved_in_debate",
  "retained",
];

const LOOP_STAGE_LABEL: Record<LoopStage, string> = {
  detected: "Detected",
  practised: "Drilled",
  improved_in_debate: "Debate improved",
  retained: "Retained",
};

function loopCta(stage: LoopStage): { href: string; label: string } {
  if (stage === "detected") return { href: "#daily-drill", label: "Do the drill →" };
  if (stage === "retained") return { href: "/history", label: "Review the debates →" };
  return { href: "/", label: stage === "improved_in_debate" ? "Test it again →" : "Test it in a debate →" };
}

function Sparkline({ values, pctLike }: { values: Array<number | null>; pctLike: boolean }) {
  const pts = values.filter((v): v is number => v !== null);
  if (pts.length < 2) return <span className="text-xs text-ink3">not enough debates</span>;
  // Honest axis, the same rule the DNA timeline records: a locally zoomed
  // floor made small movements look much larger than the stored change.
  // Every metric here has a true zero floor; ratio metrics are bounded at 1.
  const min = 0;
  const max = pctLike ? 1 : Math.max(...pts, 1);
  const span = max - min || 1;
  const coords = pts.map((v, i) => `${(i / (pts.length - 1)) * 100},${28 - ((v - min) / span) * 24 - 2}`).join(" ");
  return (
    <svg viewBox="0 0 100 28" className="h-7 w-full" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={coords} fill="none" stroke="var(--accent)" strokeWidth="1.5" />
    </svg>
  );
}

export default async function ProgressPage() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <AppShell width="narrow">
        <SignedOut
          title="Sign in to see your skill trajectory"
          description="Progress is computed from the argument graphs of debates saved to your account."
        />
      </AppShell>
    );
  }

  const topic = await getTodayTopic();
  const coachingContextPromise = loadCoachingContext(user.id, { currentTopicId: topic.id });

  // Three independent fact-loaders fire together, so the page pays one
  // parallel round-trip instead of three sequential ones. None of them
  // depends on the coaching context's outcome; they're coalesced later.
  // (Loop-latency: /progress is where a returning learner decides whether
  // today is worth a rep — serial round-trips here read as 'the product is
  // slow to remember me'.)
  const service = createServiceClient();
  const [coachingContext, drillRowsBundle, journeyInputs, scoredDebatesBundle] = await Promise.all([
    coachingContextPromise,
    service
      .from("drill_assignments")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(30)
      .then((result) => ({ drillRows: result.data, drillRowsError: result.error })),
    buildJourneyInputsForUser(user.id),
    service
      .from("solo_debates")
      // The length-normalised performance score, not the raw per-turn XP
      // total: the XP total grows with the number of rounds, so a long
      // debate would look like a strong one and a sprint would look weak.
      .select("performance_score, topic_id")
      .eq("user_id", user.id)
      .eq("status", "completed")
      .not("performance_score", "is", null)
      .order("completed_at", { ascending: false })
      .limit(100)
      .then((result) => ({ scoredDebates: result.data })),
  ]);
  const ledger = coachingContext.ledger;
  if (!ledger) {
    return (
      <AppShell width="narrow">
        <PageHeader
          eyebrow="Your argument skills"
          title="Progress temporarily unavailable"
          description="Your saved debates are safe, but the coaching ledger could not be read right now. No zero or reset progress is being inferred."
        />
        <div className="surface-card mt-4 p-5">
          <p className="text-sm text-ink3">
            This is usually a temporary read problem. Reload to try again.
          </p>
          <Link href="/progress" className="btn btn-ghost mt-3 px-3 py-1.5 text-xs">
            Try again
          </Link>
        </div>
      </AppShell>
    );
  }
  const drillOutcomes = coachingContext.drillOutcomes;
  // The OLDEST PENDING retest, not the topic-eligible one, decides which
  // skill the visible focus must exclude: the motion shown on the dashboard
  // can be the very topic the learner repaired, in which case the app
  // retargets it and the debate becomes the test. Progress must not name the
  // skill on exactly that day (retestDisclosure.ts).
  const drillRows = drillRowsBundle.drillRows;
  const drillRowsError = drillRowsBundle.drillRowsError;
  const scoredDebates = scoredDebatesBundle.scoredDebates;
  const drillAssignments: DrillAssignmentLite[] = drillRowsError ? [] : (drillRows ?? []).map((row) => ({
    id: row.id,
    dimension: row.dimension,
    assignedDate: row.assigned_date,
    createdAt: row.created_at,
    minutes: row.minutes,
    beforeScore: row.before_score,
    attemptText: row.attempt_text,
    attemptScore: row.attempt_score,
    movement: row.movement,
    status: row.status,
  }));
  const loopStatuses = drillRowsError
    ? []
    : computeLoopStatuses(ledger.points, drillAssignments)
        .sort((a, b) => (b.drillAssignedAt ?? "").localeCompare(a.drillAssignedAt ?? ""))
        .slice(0, 3);

  const summary = buildProgressSummary(ledger.points);
  const training = buildTrainingProgress(ledger.points);
  const journey = buildSkillJourney(journeyInputs.repairs, journeyInputs.weaknessRows);
  const recentlyImproved = buildRecentlyImproved(journey);
  // Canonical learner model: one coherent answer to "what should I practise
  // next and why", assembled from the same stored debates as every other
  // surface. Repair episodes and deliberate-retest outcomes feed it so a
  // successful repair is never read as mastery.
  const goal = buildCoachingGoal(
    ledger.points,
    null,
    drillOutcomes,
    skillsUnderTest(coachingContext.pendingRetests),
    coachingContext.reRepairDimensions,
    coachingContext.repairedDimensions,
  );
  const learnerModel = buildLearnerModel({
    points: ledger.points,
    repairs: journeyInputs.repairs.map((r) => ({
      targetKind: r.target_kind,
      debateId: r.debate_id,
      createdAt: r.created_at,
      succeeded: r.succeeded,
    })),
    retests: journeyInputs.repairs.flatMap((r) =>
      r.retest_debate_id && r.retest_completed_at
        ? [
            {
              targetKind: r.target_kind,
              repairDebateId: r.debate_id,
              assignedDebateId: r.retest_debate_id,
              completedAt: r.retest_completed_at,
              observable:
                r.retest_outcome === "skill-observed" || r.retest_outcome === "skill-not-observed",
              demonstrated:
                r.retest_outcome === "skill-observed"
                  ? true
                  : r.retest_outcome === "skill-not-observed"
                    ? false
                    : null,
            },
          ]
        : [],
    ),
    // The skills under silent test stay off the visible coaching: the same
    // queue and the same rule every other surface uses.
    excludeSkills: skillsUnderTest(coachingContext.pendingRetests),
    // The practice target follows the coaching line, so the two cards on this
    // screen describe one instruction instead of two.
    preferSkill: goal?.dimension ?? null,
  });
  const milestones = buildMilestones({
    repairs: journeyInputs.repairs,
    observationsByKind: Object.fromEntries(
      journeyInputs.repairs.map((r) => [r.target_kind, journeyObservationsFor(r.target_kind, journeyInputs.weaknessRows)]),
    ),
    completedLoops: journeyInputs.repairs.filter((r) => r.retest_completed_at).length,
  });
  const sourceWindow = ledger.sourceWindow;
  const progressDescription =
    sourceWindow.truncated === true && sourceWindow.totalCompletedDebates !== null
      ? `Current signals analyze ${ledger.debates} debate${ledger.debates === 1 ? "" : "s"} with usable assessment data from your latest ${sourceWindow.completedDebatesLoaded} of ${sourceWindow.totalCompletedDebates} completed debates — older debates remain in History but are outside the active coaching window.`
      : sourceWindow.truncated === null
        ? `Current signals analyze ${ledger.debates} debate${ledger.debates === 1 ? "" : "s"} with usable assessment data from a bounded latest-${sourceWindow.limit} debate window. Your lifetime completed-debate total is temporarily unavailable.`
        : `Built from ${ledger.debates} completed debate${ledger.debates === 1 ? "" : "s"} with usable assessment data — headline reads show observed direction and relative focus; raw metrics are available below.`;
  const focusLabel = goal?.dimension
    ? (summary.skills.find((s) => s.key === goal.dimension)?.label ?? goal.dimension)
    : null;
  // No focus line is not the same as no data. The copy has to say which:
  // "complete a debate" is only true when nothing has been scored yet.
  const focusHeading =
    focusLabel ??
    focusUnavailableHeading(
      ledger.points,
      drillOutcomes,
      skillsUnderTest(coachingContext.pendingRetests),
    ) ??
    "Complete a debate to unlock your focus";

  // Best/worst topic: observational aggregation over scored debates, joined to
  // their topic categories. Conservative by design (see topicInsights.ts).
  // The scoredDebates rows arrived in the earlier Promise.all.
  const topicIds = [...new Set((scoredDebates ?? []).map((d) => d.topic_id))];
  const { data: topicCategories } = topicIds.length
    ? await service.from("daily_topics").select("id, category").in("id", topicIds)
    : { data: [] };
  const categoryById = new Map((topicCategories ?? []).map((t) => [t.id, t.category as string | null]));
  const topicInsights = bestWorstTopics(
    (scoredDebates ?? []).map((d) => ({
      category: categoryById.get(d.topic_id) ?? null,
      performanceScore: d.performance_score as number | null,
    })),
  );

  // Two independent reads: one round-trip instead of two.
  const [weeklyLoop, loopChain] = await Promise.all([
    loadWeeklyLoop(user.id).catch(() => null),
    loadLoopChain(user.id).catch(() => []),
  ]);

  return (
    <AppShell width="narrow">
      <PageViewEvent name="progress_viewed" />
      <PageHeader
        eyebrow="Your argument skills"
        title="Progress"
        description={progressDescription}
      />
      {weeklyLoop && <WeeklyLoopPanel loop={weeklyLoop} />}
      <LoopChainPanel chain={loopChain} />
      {/* ── What to practise next: the one recommended action + why ────── */}
      {learnerModel.nextPractice && (
        <section
          className="surface-card p-5"
          aria-labelledby="next-practice-heading"
          data-testid="next-practice"
        >
          <p className="text-xs uppercase tracking-[0.14em] text-[var(--accent)]">
            {/* The card never says a retest is due. While a retest is pending,
                the skill under silent test is excluded from the day's target,
                so naming it here would prompt the behaviour the retest is
                meant to measure (retestDisclosure.ts). */}
            {learnerModel.nextPractice.priority === "needs-evidence"
              ? "Gather evidence"
              : learnerModel.nextPractice.priority === "coaching-focus"
                ? "Today's focus"
                : learnerModel.nextPractice.priority === "persistent-weakness"
                  ? "Focus now"
                  : "Next practice"}
          </p>
          <h2 id="next-practice-heading" className="mt-1 text-lg font-semibold">
            {learnerModel.nextPractice.label}
          </h2>
          <p className="mt-2 text-sm leading-6 text-ink2">{learnerModel.nextPractice.reason}</p>
          <dl className="mt-3 grid gap-2 text-xs">
            <div>
              <dt className="font-medium text-ink2">Today, watch for</dt>
              <dd className="text-ink3">{learnerModel.nextPractice.observable}</dd>
            </div>
            <div>
              <dt className="font-medium text-ink2">Why here</dt>
              <dd className="text-ink3">{learnerModel.nextPractice.evidence}</dd>
            </div>
          </dl>
          <p className="mt-3 rounded-lg border border-[var(--rule)] bg-surface-2 px-3 py-2 text-xs leading-4 text-ink3">
            {learnerModel.nextPractice.caveat}
          </p>
          <Link
            href="/"
            className="btn btn-primary mt-4 px-5 py-2.5 text-sm"
            data-testid="next-practice-cta"
          >
            Start today&apos;s debate{" "}
            →
          </Link>
        </section>
      )}

      {/* ── Your training story: the five honest questions ─────────────── */}
      <section className="surface-card p-5" aria-labelledby="training-story-heading" data-testid="training-story">
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--accent)]">Your training story</p>
        <h2 id="training-story-heading" className="mt-1 text-lg font-semibold">What your debates show</h2>
        <dl className="mt-3 flex flex-col gap-3">
          <div>
            <dt className="text-xs font-medium text-ink2">What did I do badly?</dt>
            <dd className="mt-0.5 text-sm leading-6 text-ink3">{learnerModel.questions.whatDidIDoBadly}</dd>
          </div>
          {learnerModel.questions.whyDoesItMatter && (
            <div>
              <dt className="text-xs font-medium text-ink2">Why does it matter?</dt>
              <dd className="mt-0.5 text-sm leading-6 text-ink3">{learnerModel.questions.whyDoesItMatter}</dd>
            </div>
          )}
          <div>
            <dt className="text-xs font-medium text-ink2">How did I repair it?</dt>
            <dd className="mt-0.5 text-sm leading-6 text-ink3">{learnerModel.questions.howDidIRepairIt}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-ink2">Did I demonstrate it later?</dt>
            <dd className="mt-0.5 text-sm leading-6 text-ink3">{learnerModel.questions.didIDemonstrateIt}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-ink2">What should I practise next?</dt>
            <dd className="mt-0.5 text-sm leading-6 text-ink3">{learnerModel.questions.whatShouldIPractiseNext}</dd>
          </div>
        </dl>
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-medium text-ink3">How much of this is certain?</summary>
          <ul className="mt-2 flex flex-col gap-1 text-xs leading-4 text-ink3">
            {learnerModel.skills
              .filter((s) => s.level !== null)
              .map((s) => (
                <li key={s.key}>
                  <span className="font-medium text-ink2">{s.label}:</span> {CLAIM_KIND_LABEL[s.claim]}
                  {" · "}
                  {EVIDENCE_LEVEL_LABEL[s.instrument]} · {s.sampleSize} debate{s.sampleSize === 1 ? "" : "s"}
                </li>
              ))}
          </ul>
          <p className="mt-2 text-xs leading-4 text-ink3">{learnerModel.honestyNote}</p>
        </details>
      </section>

      {coachingContext.status === "partial" && (
        <p className="text-xs text-ink3" role="alert">
          Some coaching context is temporarily unavailable; saved progress remains intact and no missing signal is being treated as zero.
        </p>
      )}
      {drillRowsError && (
        <p className="text-xs text-ink3" role="alert">
          Drill history is temporarily unavailable; learning-loop cards are hidden rather than treating missing assignments as zero practice.
        </p>
      )}

      {/* ── Recently improved: 1–3 real changes, no metric wall ──────────── */}
      {recentlyImproved.length > 0 && (
        <section className="surface-card p-5" aria-labelledby="recent-improved" data-testid="recently-improved">
          <p id="recent-improved" className="text-xs uppercase tracking-[0.14em] text-[var(--accent)]">Recently improved</p>
          <ul className="mt-2 flex flex-col gap-2">
            {recentlyImproved.map((item) => (
              <li key={item.label} className="text-sm leading-6 text-ink2">
                <span className="font-semibold text-ink">{item.label}:</span> {item.line}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs leading-4 text-ink3">
            Observable changes from your own debate history, with their sample size. Not a verdict on ability.
          </p>
        </section>
      )}

      {/* ── Skill Journey: the improvement stories, evidence behind them ─── */}
      {journey.length > 0 && (
        <section aria-labelledby="skill-journey">
          <div className="section-heading">
            <h2 id="skill-journey">Skill journey</h2>
            <span className="section-heading-note">weakness → repair → retest → evidence</span>
          </div>
          <div className="flex flex-col gap-3">
            {journey.map((entry) => (
              <article key={entry.dimension} className="rounded-xl border border-[var(--rule)] bg-surface-2 p-4" data-testid={`journey-${entry.dimension}`}>
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-sm font-semibold">{entry.label}</h3>
                  <span className="text-xs text-ink3">{entry.evidence.note}</span>
                </div>
                <p className="mt-2 text-sm leading-6 text-ink2" data-testid="journey-story">
                  {entry.story ?? entry.currentState}
                </p>
                <ol className="mt-3 flex flex-col gap-1.5 text-xs text-ink3">
                  {entry.trigger && (
                    <li><span className="font-medium text-ink2">Weakness:</span> {entry.trigger.detail}</li>
                  )}
                  {entry.repair && (
                    <li>
                      <span className="font-medium text-ink2">Repair:</span>{" "}
                      {FORMATIVE_STATE_LABELS[entry.repair.state as keyof typeof FORMATIVE_STATE_LABELS] ?? entry.repair.state}
                      {" — "}one rewrite of the flagged move.
                    </li>
                  )}
                  {entry.retest && (
                    <li data-testid="journey-retest">
                      <span className="font-medium text-ink2">Retest:</span> {entry.retest.label}
                    </li>
                  )}
                  {entry.laterObservations.length > 0 && (
                    <li>
                      <span className="font-medium text-ink2">Since:</span>{" "}
                      {entry.evidence.opportunitiesMet} of {entry.evidence.opportunitiesObserved} chances met across{" "}
                      {entry.evidence.eligibleDebates} eligible {entry.evidence.eligibleDebates === 1 ? "debate" : "debates"}.
                    </li>
                  )}
                </ol>
                {!entry.evidence.sufficient && (
                  <p className="mt-2 text-xs leading-4 text-ink3">
                    Evidence is still too limited for a strong claim — this is what has been observed so far, not a verdict.
                  </p>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {/* ── The seven skills: evidence-backed direction, no synthetic rating ── */}
      <section className="surface-card p-5" aria-label="Skill signals">
        <div className="flex flex-col gap-2.5" data-testid="skill-list">
          {summary.skills.map((skill) => {
            const { glyph, tone } = TREND_GLYPH[skill.trend];
            return (
              <div key={skill.key} className="grid grid-cols-[1fr_auto] items-center gap-3" data-skill={skill.key}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium">{skill.label}</span>
                  <span className="text-xs text-ink3">{skill.trendLabel}</span>
                </div>
                <span role="img" className={`tabular text-sm ${tone}`} title={skill.trendLabel} aria-label={`${skill.label}: ${skill.trendLabel}`}>
                  {glyph}
                </span>
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 border-t border-[var(--rule)] pt-3 text-xs text-ink3">
          {summary.strongest && <span>Stronger current signal: <span className="font-medium text-ink2">{summary.strongest.label}</span></span>}
          {summary.weakest && <span>Current coaching gap: <span className="font-medium text-ink2">{summary.weakest.label}</span></span>}
        </div>
        <p className="mt-3 text-xs leading-5 text-ink3">
          Trends need repeated observable opportunities before they are useful. {summary.debatesAnalysed < summary.minDebatesForStableScores && `You have ${summary.debatesAnalysed} debate${summary.debatesAnalysed === 1 ? "" : "s"} so far, so treat these as early signals.`}
        </p>
      </section>

      {training.debatesWithTrainingData > 0 && (
        <section className="surface-card p-5" aria-labelledby="training-mode-progress">
          <p className="text-xs uppercase tracking-[0.14em] text-[var(--accent)]">Training modes</p>
          <h2 id="training-mode-progress" className="mt-1 text-lg font-semibold">Pressure and delivery signals</h2>
          <p className="mt-2 text-sm leading-6 text-ink3">
            These timing and speech observations stay separate from your argument-skill trajectory. They describe how you performed under the selected training conditions, not overall debating ability.
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            {(Object.entries(training.modeTurns) as Array<[DebateModeId, number]>).map(([mode, count]) => (
              <span key={mode} className="pill">
                {DEBATE_MODES[mode].label}: {count} turn{count === 1 ? "" : "s"}
              </span>
            ))}
          </div>

          {training.spokenTurns > 0 && (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-[var(--rule)] bg-surface-2 p-3">
                <p className="text-xs text-ink3">All spoken modes · pace</p>
                <p className="mt-1 tabular text-base font-semibold">
                  {training.avgPaceWpm === null ? "—" : `${training.avgPaceWpm} WPM`}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--rule)] bg-surface-2 p-3">
                <p className="text-xs text-ink3">All spoken modes · delivery</p>
                <p className="mt-1 tabular text-base font-semibold">
                  {training.avgSpeechQuality === null ? "—" : `${training.avgSpeechQuality}/100`}
                </p>
              </div>
            </div>
          )}

          {(Object.entries(training.perMode) as Array<[DebateModeId, ModeTrainingProgress]>)
            .filter(([mode]) => mode !== "text").length > 0 && (
            <div className="mt-5">
              <h3 className="text-sm font-semibold">Within-mode signals</h3>
              <p className="mt-1 text-xs leading-5 text-ink3">
                Compare each mode with itself. A rapid rebuttal and a prepared speech are different tasks, so their raw values are not treated as interchangeable.
              </p>
              <div className="mt-3 grid gap-3">
                {(Object.entries(training.perMode) as Array<[DebateModeId, ModeTrainingProgress]>)
                  .filter(([mode]) => mode !== "text")
                  .map(([mode, stats]) => (
                    <article key={mode} className="rounded-lg border border-[var(--rule)] bg-surface-2 p-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-sm font-semibold">{DEBATE_MODES[mode].label}</p>
                        <p className="text-xs text-ink3">{stats.debates} debate{stats.debates === 1 ? "" : "s"} · {stats.turns} turn{stats.turns === 1 ? "" : "s"}</p>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                        <div><span className="text-ink3">Pace</span><p className="mt-0.5 font-semibold tabular">{stats.avgPaceWpm === null ? "—" : `${stats.avgPaceWpm} WPM`}</p></div>
                        <div><span className="text-ink3">Delivery</span><p className="mt-0.5 font-semibold tabular">{stats.avgSpeechQuality === null ? "—" : `${stats.avgSpeechQuality}/100`}</p></div>
                        <div><span className="text-ink3">Fillers</span><p className="mt-0.5 font-semibold tabular">{stats.avgFillerDensity === null ? "—" : `${stats.avgFillerDensity}/100w`}</p></div>
                        <div><span className="text-ink3">Response</span><p className="mt-0.5 font-semibold tabular">{stats.avgResponseSeconds === null ? "—" : `${stats.avgResponseSeconds}s`}</p></div>
                      </div>
                      {(stats.speechQualityChange !== null || stats.responseTimeChangeSeconds !== null) && (
                        <p className="mt-3 text-xs leading-5 text-ink3">
                          First → latest observed debate in this mode:
                          {stats.speechQualityChange !== null ? ` delivery ${stats.speechQualityChange > 0 ? "+" : ""}${stats.speechQualityChange}` : ""}
                          {stats.speechQualityChange !== null && stats.responseTimeChangeSeconds !== null ? " ·" : ""}
                          {stats.responseTimeChangeSeconds !== null ? ` response time ${stats.responseTimeChangeSeconds > 0 ? "+" : ""}${stats.responseTimeChangeSeconds}s` : ""}.
                          Observed change only; not a causal claim.
                        </p>
                      )}
                      {stats.speechQualityChange === null && stats.responseTimeChangeSeconds === null && (
                        <p className="mt-3 text-xs leading-5 text-ink3">
                          More observations are needed before showing change. Trends require at least {MIN_MODE_TREND_DEBATES} debates and {MIN_MODE_TREND_TURNS} measured turns in this mode.
                        </p>
                      )}
                    </article>
                  ))}
              </div>
            </div>
          )}

          <p className="mt-3 text-xs leading-5 text-ink3">
            Based on {training.debatesWithTrainingData} debate{training.debatesWithTrainingData === 1 ? "" : "s"} with mode metadata{training.spokenTurns > 0 ? ` and ${training.spokenTurns} spoken turn${training.spokenTurns === 1 ? "" : "s"}` : ""}.
          </p>
        </section>
      )}

      {/* ── Topic map: where the user argues strongest / weakest ───────────── */}
      {(topicInsights.best || topicInsights.worst) && (
        <section className="surface-card p-5" aria-label="Topic performance" data-testid="topic-insights">
          <p className="text-xs uppercase tracking-[0.14em] text-[var(--accent)]">Where you argue</p>
          <div className="mt-2 flex flex-col gap-1.5 text-sm">
            {topicInsights.best && (
              <p>
                <span className="text-ink3">Strongest topic:</span>{" "}
                <span className="font-semibold">{topicInsights.best.category}</span>{" "}
                <span className="text-ink3">
                  · {Math.round(topicInsights.best.averageScore)}/100 avg over {topicInsights.best.debates} debates
                </span>
              </p>
            )}
            {topicInsights.worst && (
              <p>
                <span className="text-ink3">Weakest topic:</span>{" "}
                <span className="font-semibold">{topicInsights.worst.category}</span>{" "}
                <span className="text-ink3">
                  · {Math.round(topicInsights.worst.averageScore)}/100 avg over {topicInsights.worst.debates} debates
                </span>
              </p>
            )}
          </div>
          <p className="mt-3 text-xs leading-5 text-ink3">
            {topicInsights.note ?? "Observational averages from your own debates — topic mix and difficulty vary, so treat this as a hint about what to practise, not a verdict."}
          </p>
        </section>
      )}

      {/* ── Current training focus ─────────────────────────────────────────── */}
      <section className="surface-card p-5" aria-labelledby="focus-heading" data-testid="focus-card">
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--accent)]">
          Focus this week
        </p>
        <h2 id="focus-heading" className="mt-1 text-lg font-semibold">{focusHeading}</h2>
        {goal?.goalLine && (
          <p className="mt-2 rounded-lg border border-[var(--rule)] bg-surface-2 px-3 py-2 text-sm text-ink2">
            {goal.goalLine}
            {goal.lastLine ? (
              <span className="mt-1 block text-xs text-ink3">{goal.lastLine}</span>
            ) : null}
          </p>
        )}
        {focusLabel && (
          <Link
            href="/"
            className="btn btn-ghost mt-4 w-full px-4 py-2.5 text-center text-sm sm:w-auto"
            data-testid="practice-focus"
          >
            Practice {focusLabel.toLowerCase()} in today&apos;s debate →
          </Link>
        )}
      </section>

      {/* ── Closed learning loop: weakness → drill → retest → retention ─────── */}
      {loopStatuses.length > 0 && (
        <section className="surface-card p-5" aria-labelledby="learning-loop-heading" data-testid="learning-loop">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-[var(--accent)]">Learning loop</p>
              <h2 id="learning-loop-heading" className="mt-1 text-lg font-semibold">Prove the fix sticks</h2>
            </div>
            <span className="text-xs text-ink3">
              {loopStatuses.length} recent skill{loopStatuses.length === 1 ? "" : "s"}
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-ink3">
            A drill is practice, not proof of improvement. Daily Debate checks the same skill in later debates, then
            waits for repeated evidence before calling it retained.
          </p>

          <div className="mt-4 flex flex-col gap-3">
            {loopStatuses.map((status) => {
              const currentIndex = LOOP_STAGE_ORDER.indexOf(status.stage);
              const cta = loopCta(status.stage);
              return (
                <article key={status.dimension} className="rounded-xl border border-[var(--rule)] bg-surface-2 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold">{status.label}</h3>
                    <span className="text-xs font-medium text-[var(--accent)]">{LOOP_STAGE_LABEL[status.stage]}</span>
                  </div>
                  <div
                    role="img"
                    className="mt-3 grid grid-cols-4 gap-1"
                    aria-label={`${status.label} learning loop: ${LOOP_STAGE_LABEL[status.stage]}`}
                  >
                    {LOOP_STAGE_ORDER.map((stage, index) => (
                      <span
                        key={stage}
                        className={`h-1.5 rounded-full ${index <= currentIndex ? "bg-[var(--accent)]" : "bg-[var(--rule)]"}`}
                        title={LOOP_STAGE_LABEL[stage]}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                  <p className="mt-3 text-sm text-ink2">{status.summary}</p>
                  <Link href={cta.href} className="mt-3 inline-block text-xs font-medium underline underline-offset-2">
                    {cta.label}
                  </Link>
                </article>
              );
            })}
          </div>

          <p className="mt-4 text-xs leading-5 text-ink3">
            These are observational skill trajectories from your debate history, not proof that a drill caused the
            change. A skill only reaches “retained” after improvement persists across later measurements.
          </p>
        </section>
      )}

      {/* The drill system: same focus, one concrete exercise */}
      <div id="daily-drill">
        <CoachToday showProfile={false} />
      </div>

      {/* ── Milestones: behaviour that actually happened ───────────────────── */}
      <section className="surface-card p-5" aria-labelledby="milestones-heading" data-testid="milestones">
        <h2 id="milestones-heading" className="text-sm font-semibold">Practice milestones</h2>
        <p className="mt-1 text-xs text-ink3">Based on what you actually did — not points.</p>
        <ul className="mt-3 flex flex-col gap-2">
          {milestones.map((m) => (
            <li key={m.id} className="flex items-start gap-2 text-sm" data-testid={`milestone-${m.id}`}>
              <span className={m.achieved ? "text-[var(--success)]" : "text-ink3"} aria-hidden="true">
                {m.achieved ? "✓" : "○"}
              </span>
              <span>
                <span className={m.achieved ? "font-medium text-ink" : "text-ink2"}>{m.title}</span>
                <span className="block text-xs leading-5 text-ink3">
                  {m.detail}
                  {m.remaining && !m.achieved && ` ${m.remaining}`}
                  {m.achievedAt && ` (${m.achievedAt})`}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* ── How this was calculated (progressive disclosure) ──────────────── */}
      <details className="surface-card p-5">
        <summary className="cursor-pointer text-sm font-semibold">How this was calculated</summary>

        <div className="mt-4 flex flex-col gap-6 text-sm">
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-ink3">Metric trajectories</h3>
            <p className="mt-1 text-xs text-ink3">
              Sparklines keep a zero baseline and ratio metrics a fixed 0–100% scale, so line height matches the stored movement rather than a zoomed window.
            </p>
            <div className="mt-3 flex flex-col gap-4">
              {METRIC_KEYS.map((k) => {
                const t = ledger.trajectories[k];
                const good = t.goodnessDelta;
                const tone =
                  good === null ? "text-ink3" : good > 0.02 ? "text-[var(--accent)]" : good < -0.02 ? "text-[var(--bad)]" : "text-ink3";
                const direction = HIGHER_IS_BETTER[k] ? "higher is better" : "lower is better";
                return (
                  <div key={k} className="grid grid-cols-[1fr_auto] items-center gap-3 border-b border-[var(--rule)] pb-3 last:border-0 last:pb-0">
                    <div>
                      <p className="text-xs font-medium">{METRIC_LABELS[k]}</p>
                      <p className={`tabular text-xs ${tone}`}>
                        {fmt(t.first, PCT_LIKE.has(k))} → {fmt(t.last, PCT_LIKE.has(k))}
                        {t.slopePerDebate !== null && ` · slope ${(t.slopePerDebate * 100).toFixed(1)}/debate`}
                        <span className="text-ink3"> · {direction}</span>
                      </p>
                    </div>
                    <div className="w-28">
                      <Sparkline values={t.series.map((s) => s.value)} pctLike={PCT_LIKE.has(k)} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {ledger.benchmarkBaseline && (
            <section>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink3">Versus fixed benchmark opponent</h3>
              <p className="mt-1 text-xs text-ink3">
                A canonical deterministic reference debate, scored by the identical pipeline. Positive = you beat the
                benchmark on that metric.
              </p>
              <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs tabular sm:grid-cols-3">
                {METRIC_KEYS.filter((k) => ledger.versusBaseline[k] !== undefined).map((k) => {
                  const v = ledger.versusBaseline[k];
                  const tone = v === null || v === undefined ? "" : v > 0 ? "text-[var(--accent)]" : v < 0 ? "text-[var(--bad)]" : "";
                  return (
                    <li key={k} className={tone}>
                      {METRIC_LABELS[k]}: {v === null || v === undefined ? "—" : `${v > 0 ? "+" : ""}${v}`}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <p className="text-xs leading-relaxed text-ink3">
            Observational trajectories from your own debate history — direction per metric as labelled. Sprint debates
            are included in these calculations but are noisier (3 rounds vs 5–12). Causal claims require the rated
            benchmark corpus. ({summary.skills.length} skill dimensions, {METRIC_KEYS.length} underlying metrics.)
          </p>
        </div>
      </details>

      <div className="flex gap-3">
        <Link href="/" className="btn btn-primary px-4 py-2 text-sm">
          Today&apos;s debate
        </Link>
        <Link href="/history" className="btn btn-ghost px-4 py-2 text-sm">
          Debate history
        </Link>
      </div>
    </AppShell>
  );
}
