import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/backend/server";
import AppShell from "@/components/AppShell";
import DebateRoom from "@/components/DebateRoom";
import { loadJudgeValidation } from "@/lib/judgeValidationServer";
import { assessArgumentGraph, mergeAssessmentGraphs } from "@/lib/observableAssessment";
import type { ObservableAssessment } from "@/lib/observableAssessment";
import { buildResultSnapshot } from "@/lib/resultSnapshot";
import { measurementHonestyFor, resolveDebateFormat } from "@/lib/sprint";
import type { CoachingRecord, PersistedSoloResult, SoloDebate, SoloDebateTurn } from "@/lib/types";
import type { CoachDimension } from "@/lib/adaptiveCoach";
import { loadLoopChain } from "@/lib/loopChainServer";
import { detectRecurrence, type RecurrenceAlert } from "@/lib/recurrenceAlert";
import type { ChainKind } from "@/lib/loopChain";
import { performanceScoreForTurns } from "@/lib/gamification";

export default async function DebatePage({ params }: { params: Promise<{ debateId: string }> }) {
  const { debateId } = await params;
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) {
    // A signed-out visitor following a shared/bookmarked debate link is not
    // looking at a deleted debate — send them to sign in and back, instead of
    // a "doesn't exist" dead end. Unknown debates still 404 below.
    redirect(`/login?reason=sign-in-required&next=${encodeURIComponent(`/debate/${debateId}`)}`);
  }

  const { data: debate } = await db
    .from("solo_debates")
    .select("*")
    .eq("id", debateId)
    .eq("user_id", user.id)
    .single();
  if (!debate) notFound();

  // Topic and turns are independent reads: one round-trip instead of two.
  const [{ data: topic }, { data: turns }] = await Promise.all([
    db.from("daily_topics").select("*").eq("id", debate.topic_id).single(),
    db
      .from("solo_debate_turns")
      .select("*")
      .eq("debate_id", debateId)
      .order("round_number", { ascending: true }),
  ]);
  if (!topic) notFound();

  // Replay: a finished debate is revisited often, so rebuild the same
  // result story server-side (one strength, one weakness, repair status)
  // instead of dumping the graph and transcript on the user.
  let completedResult:
    | {
        totalScore: number;
        performanceScore: number;
        argGraph?: ObservableAssessment["graph"];
        snapshot: ReturnType<typeof buildResultSnapshot> | null;
        repaired: boolean;
        honestyNote: string | null;
        summary?: PersistedSoloResult["summary"];
        bonusXP?: number;
        rewardEvents?: PersistedSoloResult["rewardEvents"];
        trainingSummary?: PersistedSoloResult["trainingSummary"];
        summarySource?: PersistedSoloResult["summarySource"];
      }
    | null = null;
  if (debate.status === "completed") {
    const persisted = debate.result_payload && typeof debate.result_payload === "object"
      ? (debate.result_payload as PersistedSoloResult)
      : null;
    const persistedAssessment = persisted?.assessment && typeof persisted.assessment === "object" && "graph" in persisted.assessment
      ? (persisted.assessment as ObservableAssessment)
      : null;
    const assessments = (turns ?? [])
      .map((t) => t.assessment as ObservableAssessment | null)
      .filter((a): a is ObservableAssessment => !!a);
    const finalAssessment = persistedAssessment ?? (
      assessments.length
        ? assessArgumentGraph(mergeAssessmentGraphs(assessments.map((a) => a.graph)), {
            sideA: "a",
            sideB: "ai",
            extractionSource: "deterministic",
            labelA: "You",
            labelB: "AI opponent",
          })
        : null
    );
    const coaching = (debate.coaching ?? null) as CoachingRecord | null;
    const goalDimension = (coaching?.dimension ?? null) as CoachDimension | null;
    const rebuiltSnapshot = finalAssessment
      ? buildResultSnapshot(finalAssessment, {
          format: debate.format === "sprint" ? "sprint" : "full",
          goalDimension,
          goalSource: coaching?.focusSource ?? null,
        })
      : null;
    const persistedSnapshot = persisted?.snapshot && typeof persisted.snapshot === "object"
      ? (persisted.snapshot as ReturnType<typeof buildResultSnapshot>)
      : null;

    const { data: repair } = await db
      .from("repair_results")
      .select("id, created_at")
      .eq("debate_id", debateId)
      .eq("succeeded", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    completedResult = {
      totalScore: debate.total_score ?? 0,
      performanceScore:
        persisted?.performanceScore ??
        performanceScoreForTurns((turns ?? []).map((turn) => turn.turn_score)),
      argGraph: persistedAssessment?.graph ?? finalAssessment?.graph,
      snapshot: persistedSnapshot ?? rebuiltSnapshot,
      repaired: !!repair,
      honestyNote: persisted?.honesty?.note ?? measurementHonestyFor(resolveDebateFormat(debate.format)).note,
      summary: persisted?.summary,
      bonusXP: persisted?.bonusXP,
      rewardEvents: persisted?.rewardEvents,
      trainingSummary: persisted?.trainingSummary,
      summarySource: persisted?.summarySource,
    };
  }

  // Judge-output honesty for this surface, derived once from the published
  // benchmark artifact (the same source /metrics uses). The room and its
  // result view broadcast the claim verbatim so scores and repair targets can
  // never read as validated ability measures while the evidence says otherwise.
  const validation = loadJudgeValidation();

  // M15: did a weakness this learner already repaired come back in this debate?
  let recurrenceAlert: RecurrenceAlert | null = null;
  const weaknessKind = completedResult?.snapshot?.weakness?.kind ?? null;
  if (weaknessKind && debate.created_at) {
    const chain = await loadLoopChain(user.id).catch(() => []);
    recurrenceAlert = detectRecurrence(chain, weaknessKind as ChainKind, String(debate.created_at));
  }

  return (
    <AppShell width="narrow">
      <DebateRoom
        debate={debate as unknown as SoloDebate}
        topic={topic}
        initialTurns={(turns ?? []) as unknown as SoloDebateTurn[]}
        completedResult={completedResult}
        soloValidation={validation.surfaces["solo-training"]}
        repairValidation={validation.surfaces.repair}
        recurrenceAlert={recurrenceAlert}
      />
    </AppShell>
  );
}
