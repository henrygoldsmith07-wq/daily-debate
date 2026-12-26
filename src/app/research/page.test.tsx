import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/AppShell", () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

// Fixed artifact + fixed clock so the page's claims are deterministic: the run
// is 17 days old at the injected "now", so the benchmark is stale and no
// surface may claim validation.
vi.mock("@/lib/judgeValidationServer", async () => {
  const { assessJudgeValidation } = await import("@/lib/judgeValidation");
  const artifact = {
    at: "2026-10-19T09:38:02.496Z",
    allPass: false,
    gates: { humanAgreementMin: 0.75, eceMax: 0.08, providerReliabilityMin: 0.75 },
    results: [
      {
        model: "model-a",
        humanAgreement: 0.714,
        agreementN: 14,
        ece: 0.11,
        gates: [
          { name: "provider reliability", pass: true },
          { name: "fixture-label agreement", pass: false },
          { name: "ECE", pass: false },
        ],
      },
      {
        model: "model-b",
        humanAgreement: 0.65,
        agreementN: 24,
        ece: 0.2,
        gates: [
          { name: "provider reliability", pass: true },
          { name: "fixture-label agreement", pass: false },
          { name: "ECE", pass: false },
        ],
      },
    ],
  };
  return {
    loadJudgeValidation: () => assessJudgeValidation({ artifact, nowIso: "2026-11-05T00:00:00Z" }),
  };
});

import ResearchPage from "./page";

describe("research page", () => {
  it("states what each surface may claim today from the published benchmark artifact", () => {
    const html = renderToStaticMarkup(<ResearchPage />);
    expect(html).toContain("What each surface may claim today");
    expect(html).toContain("Solo training");
    expect(html).toContain("Weak-link repair");
    expect(html).toContain("PvP verdicts");
    expect(html).toContain("Guest practice");
    expect(html).toContain("(run 2026-10-19)");
    expect(html).toContain("stale");
    expect(html).toContain("0.714 agreement at n=14");
    expect(html).toContain("provisional");
    expect(html).toContain("gated off");
  });

  it("keeps the evidence-class and validation sections alongside the claims", () => {
    const html = renderToStaticMarkup(<ResearchPage />);
    expect(html).toContain("Two assessment paths");
    expect(html).toContain("Evidence classes");
    expect(html).toContain("Validation &amp; metrics");
  });
});
