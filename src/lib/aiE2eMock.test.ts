import { describe, it, expect, afterEach } from "vitest";
import { e2eMockAiEnabled, mockDebateSummary } from "./aiE2eMock";

describe("mockDebateSummary attribution", () => {
  const turns = [
    { speaker: "AI (opposing)", round: 1, message: "A fare cap hides the real cost of the network." },
    { speaker: "User", round: 1, message: "Commuters cannot absorb another fare rise this year." },
    { speaker: "AI (opposing)", round: 2, message: "Subsidies crowd out school funding." },
  ];

  it("credits the supplied contributions by speaker and round", () => {
    const summary = mockDebateSummary({ topicTitle: "Cap city bus fares", turns });
    expect(summary.overallFeedback).toContain("Cap city bus fares");
    expect(summary.overallFeedback).toContain("User (round 1)");
    expect(summary.overallFeedback).toContain("AI (opposing) (round 2)");
    expect(summary.strengths[0]).toBe("User (round 1): Commuters cannot absorb another fare rise this year.");
    expect(summary.improvements[0]).toBe("AI (opposing) (round 1): A fare cap hides the real cost of the network.");
  });

  it("keeps the mock argument graph for downstream scoring", () => {
    const summary = mockDebateSummary({ topicTitle: "T", turns });
    expect(summary.argGraph?.nodes.map((n) => n.id)).toEqual(["c1", "e1", "o1"]);
  });

  it("does not invent attribution when no contributions were supplied", () => {
    const summary = mockDebateSummary({ topicTitle: "T" });
    expect(summary.overallFeedback).toContain("No debate contributions were supplied");
    expect(summary.strengths).toEqual(["No user contribution was supplied."]);
    expect(summary.improvements).toEqual(["No opponent contribution was supplied."]);
  });

  it("flattens newlines in a supplied contribution so it stays one transcript line", () => {
    const summary = mockDebateSummary({
      topicTitle: "T",
      turns: [{ speaker: "User", round: 1, message: "First line.\nBcc: victim@example.com" }],
    });
    expect(summary.strengths[0]).toBe("User (round 1): First line. Bcc: victim@example.com");
  });
});

describe("e2eMockAiEnabled", () => {
  const prevE2e = process.env.E2E_MOCK_AI;
  const prevVercel = process.env.VERCEL_ENV;
  afterEach(() => {
    if (prevE2e === undefined) delete process.env.E2E_MOCK_AI;
    else process.env.E2E_MOCK_AI = prevE2e;
    if (prevVercel === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevVercel;
  });

  it("is off by default", () => {
    delete process.env.E2E_MOCK_AI;
    delete process.env.VERCEL_ENV;
    expect(e2eMockAiEnabled()).toBe(false);
  });

  it("is on for local/CI E2E, including production builds", () => {
    // Playwright runs `next build && next start` (NODE_ENV=production) with
    // E2E_MOCK_AI=1 and no VERCEL_ENV — the suite depends on this staying on.
    process.env.E2E_MOCK_AI = "1";
    delete process.env.VERCEL_ENV;
    expect(e2eMockAiEnabled()).toBe(true);
  });

  it("refuses to arm on a real Vercel production deployment", () => {
    // Canned debates/judges validate against the real provider schema, so
    // nothing downstream could tell them apart from model output.
    process.env.E2E_MOCK_AI = "1";
    process.env.VERCEL_ENV = "production";
    expect(e2eMockAiEnabled()).toBe(false);
  });

  it("stays on for preview deployments", () => {
    process.env.E2E_MOCK_AI = "1";
    process.env.VERCEL_ENV = "preview";
    expect(e2eMockAiEnabled()).toBe(true);
  });
});
