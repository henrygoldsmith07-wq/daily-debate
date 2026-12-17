import { describe, expect, it, vi } from "vitest";

/**
 * The offline provider path is the one CI/local E2E actually executes. Prove
 * that summarizeSoloDebate forwards the typed transcript rows to the mock, so
 * the generated closing summary stays attributed to the supplied contributions.
 */
describe("summarizeSoloDebate (offline provider path)", () => {
  it("keeps speaker and round attribution from the supplied rows", async () => {
    vi.stubEnv("E2E_MOCK_AI", "1");
    vi.stubEnv("VERCEL_ENV", "");
    const { summarizeSoloDebate } = await import("./openrouter");
    const turns = [
      { speaker: "AI (opposing)", round: 1, message: "A fare cap hides the real cost of the network." },
      { speaker: "User", round: 1, message: "Commuters cannot absorb another fare rise this year." },
    ];
    const summary = await summarizeSoloDebate({ topicTitle: "Cap city bus fares", turns });
    expect(summary.overallFeedback).toContain("Cap city bus fares");
    expect(summary.overallFeedback).toContain("User (round 1)");
    expect(summary.strengths[0]).toContain("User (round 1): ");
    expect(summary.improvements[0]).toContain("AI (opposing) (round 1): ");
    vi.unstubAllEnvs();
  });
});
