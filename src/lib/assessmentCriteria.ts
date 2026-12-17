// The rules of the assessment, published before the learner speaks.
//
// Comparable products (Debatable's judge-integrity page, Debate Ladder's
// "scored on ..." copy) publish what a judge will reward before a round starts.
// Daily Debate's solo scoring is deterministic, so its rules can be stated
// exactly rather than approximated. This module is the single published view:
// every criterion is read from the canonical skill taxonomy, and the format
// caveat is the same honesty note the result screen applies afterwards. If a
// scoring dimension changes, the published rules and their fingerprint change
// with it instead of silently going stale.
//
// Pure: no I/O, no model calls, no learner data.

import { measurementHonestyFor, resolveDebateFormat } from "./sprint";
import { SKILL_DIMENSION_KEYS, SKILL_DIMENSIONS, type SkillDimensionKey } from "./skillTaxonomy";

export interface PublishedCriterion {
  key: SkillDimensionKey;
  label: string;
  /** Plain-language statement of the observable move that counts. */
  counts: string;
}

/** One line per canonical dimension, in canonical order — never a separate copy. */
export const PUBLISHED_CRITERIA: readonly PublishedCriterion[] = SKILL_DIMENSION_KEYS.map((key) => {
  const dimension = SKILL_DIMENSIONS[key];
  return { key, label: dimension.label, counts: dimension.skill };
});

export const PUBLISHED_RULES_INTRO =
  "A finished debate is read for seven observable moves in what you wrote. " +
  "The opponent's persona and difficulty change how hard they push, not what counts.";

export const PUBLISHED_RULES_BASELINE =
  "These moves are deterministic and inspectable, but they are not a validated " +
  "measure of debating ability. No score or mastery claim is made before you debate.";

/**
 * A short, stable fingerprint of the published rules. It is derived only from
 * the canonical dimensions, so a change to what is scored changes this value —
 * the same integrity idea as pinning a rubric, without freezing it in an
 * external document that could drift from the code.
 */
export function publishedRulesFingerprint(): string {
  const source = PUBLISHED_CRITERIA.map((c) => `${c.key}:${c.label}:${c.counts}`).join("|");
  let hash = 2166136261;
  for (let i = 0; i < source.length; i += 1) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export interface PublishedRules {
  criteria: readonly PublishedCriterion[];
  intro: string;
  baseline: string;
  /** `reduced` for short or structurally narrow formats, else `standard`. */
  confidence: "reduced" | "standard";
  /** The exact caveat this format will also carry on its result. */
  formatNote: string | null;
  fingerprint: string;
}

export function publishedRulesForFormat(format: unknown): PublishedRules {
  const honesty = measurementHonestyFor(resolveDebateFormat(format));
  return {
    criteria: PUBLISHED_CRITERIA,
    intro: PUBLISHED_RULES_INTRO,
    baseline: PUBLISHED_RULES_BASELINE,
    confidence: honesty.confidence,
    formatNote: honesty.note,
    fingerprint: publishedRulesFingerprint(),
  };
}
