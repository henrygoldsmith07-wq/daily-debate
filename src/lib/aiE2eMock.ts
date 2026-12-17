import "server-only";

import type { DebateSummary } from "./types";
import type { DebateTurnResult } from "./openrouter";
import type { ArgGraph } from "./argGraph";

/**
 * Deterministic offline AI for authenticated E2E runs.
 *
 * The E2E specs cannot intercept the server-side provider calls (Playwright
 * routes only see browser traffic), and CI must not spend tokens or hold API
 * keys. Setting E2E_MOCK_AI=1 on the *server* switches the provider chain's
 * entry points to the scripted responses below. This flag is never set in real
 * deployments.
 *
 * Shapes mirror what the provider schema validation accepts so the routes'
 * own validation still exercises.
 */

export function e2eMockAiEnabled(): boolean {
  if (process.env.E2E_MOCK_AI !== "1") return false;
  // The mock serves canned debates/judges that validate against the real
  // provider schema, so nothing downstream can distinguish them from real
  // model output. Refuse to arm it on a real production deployment even if
  // the variable leaks in. Local and CI E2E (production builds included)
  // never set VERCEL_ENV=production, so the suite keeps working.
  return process.env.VERCEL_ENV !== "production";
}

export function mockDebateOpening(): string {
  return "To open: your position rests on efficiency, but efficiency claims must survive a distributional challenge. Consider who bears the adjustment costs before claiming a net benefit. According to NREL data, costs have fallen; yet grid reliability requires storage investment, which shifts the total calculation across regions and time horizons.";
}

export function mockDebateTurn(): DebateTurnResult {
  return {
    aiMessage:
      "However, consider the counterfactual: without accounting for adjustment costs, the claimed outcome may not hold across regions and time horizons. Your response asserts the benefit but does not engage the distributional evidence on the other side.",
    feedback: "Good structural argument — clear claim, but add a cited source to strengthen the evidence.",
  };
}

/**
 * The scripted turn, streamed word-by-word like a real provider would, so the
 * E2E suite exercises the streaming route and the incremental UI rather than
 * only the non-streaming fallback. Small fixed delay; E2E_MOCK_STREAM_DELAY_MS
 * overrides it (0 disables the pause).
 */
export async function streamMockDebateTurn(onDelta: (text: string) => void): Promise<DebateTurnResult> {
  const turn = mockDebateTurn();
  const configured = Number(process.env.E2E_MOCK_STREAM_DELAY_MS);
  const delayMs = Number.isFinite(configured) && configured >= 0 ? configured : 15;
  const pieces = turn.aiMessage.match(/\S+\s*/g) ?? [turn.aiMessage];
  for (const piece of pieces) {
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    try {
      onDelta(piece);
    } catch {
      // display is best-effort
    }
  }
  return turn;
}

/**
 * A generated-text summary in the offline path is still generated text. It
 * must stay attributable to the contributions the caller supplied: the real
 * provider receives typed server rows with speaker and round labels, so the
 * mock derives its words from those same rows instead of inventing a verdict
 * about a debate it never saw. With no rows it says so rather than crediting
 * nobody with a made-up performance.
 */
export function mockDebateSummary(params?: {
  topicTitle?: string;
  turns?: Array<{ speaker: string; round: number; message: string }>;
}): DebateSummary {
  const turns = params?.turns ?? [];
  const credit = (turn: { speaker: string; round: number }) => `${turn.speaker} (round ${turn.round})`;
  const quote = (turn: { speaker: string; round: number; message: string }) => {
    const oneLine = String(turn.message ?? "").replace(/\s+/g, " ").trim();
    return `${credit(turn)}: ${oneLine.length > 200 ? `${oneLine.slice(0, 199)}…` : oneLine}`;
  };
  const userTurns = turns.filter((turn) => turn.speaker === "User");
  const opponentTurns = turns.filter((turn) => turn.speaker.startsWith("AI"));
  const overallFeedback = turns.length
    ? `On "${params?.topicTitle ?? "the motion"}", this generated summary draws on ${turns.map(credit).join("; ")}. Those are the supplied contributions it describes.`
    : "No debate contributions were supplied, so this summary makes no claim about the session.";
  return {
    overallFeedback,
    strengths: userTurns.length
      ? userTurns.slice(0, 2).map(quote)
      : ["No user contribution was supplied."],
    improvements: opponentTurns.length
      ? opponentTurns.slice(0, 2).map(quote)
      : ["No opponent contribution was supplied."],
    argGraph: {
      nodes: [
        { id: "c1", kind: "claim", owner: "a", text: "E2E claim under test.", round: 1 },
        { id: "e1", kind: "evidence", owner: "a", text: "Supporting evidence.", round: 1, evidenceStrength: "cited", citations: [{ sourceName: "NREL", homepage: "https://www.nrel.gov" }] },
        { id: "o1", kind: "counterclaim", owner: "ai", text: "Counter-position raised by the opponent.", round: 1 },
      ],
      edges: [{ from: "e1", to: "c1", relation: "supports" }],
      dropped: [],
      contradictions: [],
      concessions: [],
      fallacies: [],
      evidenceStats: {
        total: 1,
        byOwner: { a: 1, b: 0, ai: 0 },
        byStrength: { anecdotal: 0, general: 0, cited: 1, strong: 0 },
        unsupportedClaimIds: [],
      },
      impactComparison: null,
    },
  };
}

// The PvP verdict path derives winner and scores from the argGraph itself
// (finalizePvpAssessment ignores any model-supplied numbers), so the mock must
// return the same extractor shape as a real judge call: rationale + graph.
// Side "a" carries two supported claims with cited evidence; side "b" carries
// one unsupported claim, so the deterministic assessment favours "a".
export function mockPvpJudge(): { rationale: string; argGraph: ArgGraph } {
  return {
    rationale: "Player A presented more grounded claims with cited evidence; Player B's assertions went unsupported.",
    argGraph: {
      nodes: [
        { id: "ca1", kind: "claim", owner: "a", text: "Player A opens with a specific claim.", round: 1 },
        { id: "ea1", kind: "evidence", owner: "a", text: "NREL data supports the cost trend.", round: 1, evidenceStrength: "cited", citations: [{ sourceName: "NREL", homepage: "https://www.nrel.gov" }] },
        { id: "ca2", kind: "claim", owner: "a", text: "Player A rebuts with a second claim.", round: 2 },
        { id: "ea2", kind: "evidence", owner: "a", text: "Reuters reporting backs the rebuttal.", round: 2, evidenceStrength: "cited", citations: [{ sourceName: "Reuters", homepage: "https://www.reuters.com" }] },
        { id: "cb1", kind: "claim", owner: "b", text: "Player B asserts the opposite.", round: 1 },
        { id: "cb2", kind: "claim", owner: "b", text: "Player B restates without support.", round: 2 },
      ],
      edges: [
        { from: "ea1", to: "ca1", relation: "supports" },
        { from: "ea2", to: "ca2", relation: "supports" },
        { from: "ca2", to: "cb1", relation: "rebuts" },
      ],
      dropped: [{ nodeId: "cb2", text: "Player B never answers the cost-trend evidence.", owner: "b", round: 2 }],
      contradictions: [],
      concessions: [],
      fallacies: [],
      evidenceStats: {
        total: 2,
        byOwner: { a: 2, b: 0, ai: 0 },
        byStrength: { anecdotal: 0, general: 0, cited: 2, strong: 0 },
        unsupportedClaimIds: ["cb1", "cb2"],
      },
      impactComparison: null,
    },
  };
}

export function mockMotionPrep(): import("./motionPrep").MotionPrep {
  return {
    for: {
      strongest: "The measurable benefit is large and arrives quickly for the people most affected.",
      ifTheySay: "The costs fall on people who never agreed to them.",
      reply: "Then target the transition support at them; that answers the cost without giving up the benefit.",
    },
    against: {
      strongest: "The change shifts real costs onto people with the least room to absorb them.",
      ifTheySay: "The benefit is too large to give up over transition costs.",
      reply: "A benefit that depends on unfunded costs is a transfer, not a gain; show who pays first.",
    },
  };
}
