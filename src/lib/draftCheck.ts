// Pre-submit draft check for the solo debate room ("check while you write").
//
// Competitors surveyed via Flovia (Dec 2026): The Debate Prep checks each part
// of an argument as it is written and attaches the note to the exact sentence;
// DebateOwl turns the weakest point of a round into a rebuild-and-retry drill;
// Debate Ladder scores one speech with one fix. Daily Debate already checks a
// turn AFTER it is sent (live hints for the next round) and a finished debate
// (one weakness + repair) — but the writer got no formative signal while the
// draft was still editable.
//
// This module reuses the one deterministic wording check the product already
// trusts for guests (`inspectGuestResponse` in guestAssessment.ts: claim,
// reasoning link, engagement with the opponent's actual words, impact
// comparison, named evidence). It adds no score, no model call and no new
// detector: the same signals, shown before sending instead of after. It never
// blocks Send — it is a checklist the learner can act on or ignore.
//
// Formative only, and labelled as such (DRAFT_CHECK_NOTE): these are surface
// wording cues, so a paraphrase that answers the opponent without sharing
// their words can be missed, and cue words alone do not make the move good.
//
// Retest disclosure (retestDisclosure.ts): a draft hint IS a prompt. When this
// debate is carrying a deliberate retest, the item that cues the skill under
// test is dropped before render, exactly as liveCoachingForTurn drops a hint
// before its cap. The caller passes the assignment's repair kind
// (`coaching.repairRetest.targetKind`); unexpected kinds suppress nothing.
// Item-to-dimension tags follow liveCoaching.ts LIVE_HINT_SKILLS where the
// observable overlaps (opponent engagement cues rebuttal AND clarity) and
// skillTaxonomy's crosswalk elsewhere (reasoning -> logic). The claim item is
// deliberately untagged: stating a position is a guest-mode part check, not
// the structure metric (dropped arguments / contradictions) a structure
// retest measures, so it cues nothing a retest is measuring.

import { inspectGuestResponse } from "./guestAssessment";
import type { CoachDimension } from "./adaptiveCoach";

export type DraftCheckKey = "claim" | "reasoning" | "opponent" | "impact" | "evidence";

export interface DraftCheckItem {
  key: DraftCheckKey;
  /** The part of the argument this row checks, in plain words. */
  label: string;
  observed: boolean;
  /** What to add when the move is not seen in the draft yet. */
  hint: string;
  /** Skills this hint cues; an item cueing the skill under test is suppressed. */
  dimensions: readonly CoachDimension[];
}

export interface DraftCheckReport {
  items: DraftCheckItem[];
  /** Rows removed because they cue the skill under silent test. */
  suppressedCount: number;
  wordCount: number;
  /** Under the guest check's substantive floor (8 words): every row is a miss. */
  tooShort: boolean;
}

export const DRAFT_CHECK_NOTE =
  "A quick local wording check on this draft only — not a score and not a verdict. " +
  "It looks for surface cues, so a good paraphrase can be missed and cue words alone do not prove the move. " +
  "Sending is always your choice; the real test is the next debate, without a prompt.";

const ITEM_DEFS: Array<{
  key: DraftCheckKey;
  label: string;
  hint: string;
  dimensions: readonly CoachDimension[];
  observed: (s: ReturnType<typeof inspectGuestResponse>) => boolean;
}> = [
  {
    key: "claim",
    label: "You state a position",
    hint: "State one clear position in the first sentence.",
    dimensions: [],
    observed: (s) => s.hasClaim,
  },
  {
    key: "reasoning",
    label: "You give a reason",
    hint: "Add the link — why this follows, with a because, so, or which means.",
    dimensions: ["logic"],
    observed: (s) => s.hasReasoning,
  },
  {
    key: "opponent",
    label: "You answer their specific point",
    hint: "Name their specific point, then answer that point.",
    dimensions: ["rebuttal", "clarity"],
    observed: (s) => s.addressesOpponent,
  },
  {
    key: "impact",
    label: "You compare the trade-off",
    hint: "Say which consequence matters more, and why.",
    dimensions: ["impact"],
    observed: (s) => s.comparesImpacts,
  },
  {
    key: "evidence",
    label: "You name a source",
    hint: "Name a real source, study, report or dataset for one factual claim.",
    dimensions: ["evidence"],
    observed: (s) => s.namesEvidence,
  },
];

/**
 * Build the draft checklist for `text` against the opponent's latest speech.
 * `suppressKind` is the repair kind of this debate's deliberate-retest
 * assignment when this debate carries one (null/unknown suppresses nothing).
 * Repair-kind strings are the coach-dimension strings for every kind that
 * exists (repairRetest.ts REPAIR_KIND_TO_DIMENSION), so suppression is a
 * direct tag match.
 */
export function draftCheckFor(
  text: string,
  opponentText: string,
  options?: { suppressKind?: string | null },
): DraftCheckReport {
  const signals = inspectGuestResponse(text, opponentText);
  const suppress = options?.suppressKind ?? null;
  const all: DraftCheckItem[] = ITEM_DEFS.map((d) => ({
    key: d.key,
    label: d.label,
    hint: d.hint,
    dimensions: d.dimensions,
    observed: d.observed(signals),
  }));
  const items = suppress
    ? all.filter((item) => !item.dimensions.includes(suppress as CoachDimension))
    : all;
  return {
    items,
    suppressedCount: all.length - items.length,
    wordCount: signals.wordCount,
    tooShort: signals.wordCount < 8,
  };
}
