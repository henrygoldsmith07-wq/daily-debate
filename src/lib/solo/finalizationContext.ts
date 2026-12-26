import "server-only";

import type { BackendClient } from "@/lib/backend/client";
import type { ObservableAssessment } from "@/lib/observableAssessment";
import { countWeaknessesForSide } from "@/lib/repairEffectiveness";
import { mergeSoloAssessmentsByDebate } from "@/lib/soloAssessmentHistory";
import { MAX_ROUNDS } from "@/lib/types";

export type SoloFinalizationContextFailureStage =
  | "topic"
  | "prior-debates"
  | "prior-turns";

export type SoloFinalizationContextResult =
  | {
      ok: true;
      topic: { title: string; category: string | null };
      priorAssessments: ObservableAssessment[];
      priorDebateKinds: Array<{ completedAt: string; kinds: Record<string, number> }>;
    }
  | {
      ok: false;
      stage: SoloFinalizationContextFailureStage;
      message: string;
    };

export async function loadSoloFinalizationContext(params: {
  db: BackendClient;
  userId: string;
  debateId: string;
  topicId: string;
}): Promise<SoloFinalizationContextResult> {
  const { db, userId, debateId, topicId } = params;

  // The topic row and the learner's prior debates do not depend on each other,
  // so both reads go out together: the finish path is the result moment and
  // every sequential round-trip there is latency the learner waits through.
  const [{ data: topic, error: topicError }, { data: priorDebates, error: priorDebatesError }] = await Promise.all([
    db
      .from("daily_topics")
      .select("title, category")
      .eq("id", topicId)
      .single(),
    db
      .from("solo_debates")
      .select("id, completed_at")
      .eq("user_id", userId)
      .eq("status", "completed")
      .neq("id", debateId)
      .order("completed_at", { ascending: false })
      .limit(5),
  ]);
  if (topicError || !topic) {
    return {
      ok: false,
      stage: "topic",
      message: topicError?.message ?? "Topic row unavailable.",
    };
  }
  if (priorDebatesError) {
    return {
      ok: false,
      stage: "prior-debates",
      message: priorDebatesError.message,
    };
  }

  if (!priorDebates?.length) {
    return { ok: true, topic, priorAssessments: [], priorDebateKinds: [] };
  }

  const { data: priorTurns, error: priorTurnsError } = await db
    .from("solo_debate_turns")
    .select("debate_id, assessment")
    .in("debate_id", priorDebates.map((debate) => debate.id))
    .not("assessment", "is", null)
    .order("round_number", { ascending: true })
    .limit(priorDebates.length * MAX_ROUNDS);
  if (priorTurnsError) {
    return {
      ok: false,
      stage: "prior-turns",
      message: priorTurnsError.message,
    };
  }

  const mergedByDebate = mergeSoloAssessmentsByDebate(
    (priorTurns ?? []) as Array<{ debate_id: string; assessment: unknown }>,
  );

  const priorAssessments = priorDebates
    .map((debate) => mergedByDebate.get(debate.id) ?? null)
    .filter((assessment): assessment is ObservableAssessment => assessment !== null);

  const priorDebateKinds = buildPriorDebateKinds(priorDebates, mergedByDebate);

  return { ok: true, topic, priorAssessments, priorDebateKinds };
}

/**
 * Oldest-first weakness-kind counts per prior debate. A debate whose completion
 * time is missing or unparseable is left out: stamping "now" on it would place
 * it at the end of the timeline and distort repair-effectiveness windows.
 */
export function buildPriorDebateKinds(
  priorDebates: Array<{ id: string; completed_at: string | null }>,
  mergedByDebate: Map<string, ObservableAssessment>,
): Array<{ completedAt: string; kinds: Record<string, number> }> {
  return priorDebates
    .map((debate) => {
      const merged = mergedByDebate.get(debate.id);
      if (!merged) return null;
      if (!debate.completed_at || !Number.isFinite(Date.parse(debate.completed_at))) return null;
      return {
        completedAt: debate.completed_at,
        kinds: countWeaknessesForSide(merged.graph, "a"),
      };
    })
    .filter((value): value is { completedAt: string; kinds: Record<string, number> } => value !== null)
    .reverse();
}
