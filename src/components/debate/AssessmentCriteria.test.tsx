import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import AssessmentCriteria from "./AssessmentCriteria";
import { PUBLISHED_CRITERIA, publishedRulesFingerprint } from "@/lib/assessmentCriteria";
import { measurementHonestyFor } from "@/lib/sprint";

describe("AssessmentCriteria", () => {
  it("is a native disclosure in the room, listing every published criterion before the first answer", () => {
    // Static markup escapes apostrophes; compare the copy after unescaping.
    const html = renderToStaticMarkup(<AssessmentCriteria format="full" />).replace(/&#x27;/g, "'");
    expect(html).toContain("<details");
    expect(html).toContain("<summary");
    expect(html).toContain("How you'll be assessed");
    expect(html).toContain('data-testid="published-assessment-rules"');
    expect(html).toContain(`data-fingerprint="${publishedRulesFingerprint()}"`);
    for (const criterion of PUBLISHED_CRITERIA) {
      expect(html).toContain(`data-criterion="${criterion.key}"`);
      expect(html).toContain(criterion.label);
      expect(html).toContain(criterion.counts);
    }
    expect(html).toContain("not a validated");
    expect(html).not.toContain("out of 100");
  });

  it("shows the same reduced-confidence caveat the Sprint result will show", () => {
    const html = renderToStaticMarkup(<AssessmentCriteria format="sprint" />);
    expect(html).toContain('data-confidence="reduced"');
    expect(html).toContain('data-testid="published-format-caveat"');
    expect(html).toContain(measurementHonestyFor("sprint").note!);
  });

  it("does not pad a full debate with a caveat it will not apply", () => {
    const html = renderToStaticMarkup(<AssessmentCriteria format="full" />);
    expect(html).toContain('data-confidence="standard"');
    expect(html).not.toContain("published-format-caveat");
  });
});
