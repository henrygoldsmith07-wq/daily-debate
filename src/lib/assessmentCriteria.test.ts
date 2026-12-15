import { describe, expect, it } from "vitest";
import {
  PUBLISHED_CRITERIA,
  PUBLISHED_RULES_BASELINE,
  PUBLISHED_RULES_INTRO,
  publishedRulesFingerprint,
  publishedRulesForFormat,
} from "./assessmentCriteria";
import { measurementHonestyFor } from "./sprint";
import { SKILL_DIMENSION_KEYS, SKILL_DIMENSIONS } from "./skillTaxonomy";

describe("published assessment rules", () => {
  it("is one line per canonical skill, in canonical order, never a second copy", () => {
    expect(PUBLISHED_CRITERIA.map((c) => c.key)).toEqual([...SKILL_DIMENSION_KEYS]);
    for (const criterion of PUBLISHED_CRITERIA) {
      expect(criterion.label).toBe(SKILL_DIMENSIONS[criterion.key].label);
      expect(criterion.counts).toBe(SKILL_DIMENSIONS[criterion.key].skill);
    }
    expect(new Set(PUBLISHED_CRITERIA.map((c) => c.key)).size).toBe(SKILL_DIMENSION_KEYS.length);
  });

  it("fingerprints exactly the published criteria, so a scoring change cannot go unnoticed", () => {
    const source = PUBLISHED_CRITERIA.map((c) => `${c.key}:${c.label}:${c.counts}`).join("|");
    let hash = 2166136261;
    for (let i = 0; i < source.length; i += 1) {
      hash ^= source.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    expect(publishedRulesFingerprint()).toBe((hash >>> 0).toString(16).padStart(8, "0"));
    expect(publishedRulesFingerprint()).toMatch(/^[0-9a-f]{8}$/);
  });

  it("publishes the same honest caveat the result will apply, per format", () => {
    for (const format of ["sprint", "flash", "cross-examination", "socratic", "full"] as const) {
      const rules = publishedRulesForFormat(format);
      const honesty = measurementHonestyFor(format);
      expect(rules.confidence).toBe(honesty.confidence);
      expect(rules.formatNote).toBe(honesty.note);
    }
    // Unknown values fail closed to the full-debate rules, as routes do.
    expect(publishedRulesForFormat("nonsense").confidence).toBe("standard");
    expect(publishedRulesForFormat("nonsense").formatNote).toBeNull();
  });

  it("states what counts without claiming a validated score or mastery", () => {
    expect(PUBLISHED_RULES_INTRO).toContain("seven observable moves");
    expect(PUBLISHED_RULES_BASELINE).toContain("not a validated");
    expect(PUBLISHED_RULES_BASELINE).toContain("No score or mastery claim");
    expect(`${PUBLISHED_RULES_INTRO} ${PUBLISHED_RULES_BASELINE}`).not.toMatch(/out of 100|\d+%/);
  });
});
