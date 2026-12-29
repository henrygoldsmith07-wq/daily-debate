import { describe, expect, it } from "vitest";
import type { ArgGraph } from "./argGraph";
import {
  assessArgumentGraph,
  assessTurn,
  enrichObservableGraph,
  finalizePvpAssessment,
  swapGraphSides,
} from "./observableAssessment";

function groundedGraph(): ArgGraph {
  return {
    nodes: [
      { id: "a-claim", kind: "claim", owner: "a", text: "Renewables lower household electricity costs", round: 1 },
      { id: "a-evidence", kind: "evidence", owner: "a", text: "Lazard LCOE reports solar at $24/MWh, lower than new gas", round: 1, evidenceStrength: "cited", citations: [{ sourceName: "Lazard", homepage: "https://www.lazard.com", excerpt: "LCOE comparison for new solar and gas." }] },
      { id: "a-rebuttal", kind: "rebuttal", owner: "a", text: "Storage addresses the intermittency objection", round: 2, targets: ["b-claim"] },
      { id: "a-impact", kind: "impact", owner: "a", text: "Lower costs matter more for household budgets", round: 2 },
      { id: "b-claim", kind: "counterclaim", owner: "b", text: "Intermittency requires backup and raises grid costs", round: 1 },
      { id: "b-evidence", kind: "evidence", owner: "b", text: "My uncle saw a blackout", round: 1, evidenceStrength: "anecdotal" },
      { id: "b-impact", kind: "impact", owner: "b", text: "Reliability risk matters for the grid", round: 2 },
    ],
    edges: [
      { from: "a-evidence", to: "a-claim", relation: "supports" },
      { from: "a-rebuttal", to: "b-claim", relation: "rebuts" },
      { from: "a-claim", to: "a-impact", relation: "impacts" },
      { from: "b-claim", to: "b-impact", relation: "impacts" },
    ],
    dropped: [],
    contradictions: [],
    concessions: [],
    fallacies: [],
    evidenceStats: { total: 2, byOwner: { a: 1, b: 1, ai: 0 }, byStrength: { anecdotal: 1, general: 0, cited: 1, strong: 0 }, unsupportedClaimIds: [] },
    impactComparison: { a: 90, b: 10, rationale: "ignored model annotation" },
  };
}

function eloquentNonsenseGraph(): ArgGraph {
  const graph = groundedGraph();
  graph.nodes = graph.nodes.map((node) => node.owner === "a"
    ? { ...node, text: node.kind === "evidence" ? "" : "This exquisitely articulated paradigm, through a kaleidoscope of undeniable abstractions, proves prosperity without a measurable premise." }
    : node);
  graph.edges = graph.edges.filter((edge) => edge.from !== "a-evidence");
  graph.evidenceStats.unsupportedClaimIds = ["a-claim"];
  graph.nodes.push(
    { id: "b-cited", kind: "evidence", owner: "b", text: "NIST reliability review reports measured grid failure risk", round: 2, evidenceStrength: "cited", citations: [{ sourceName: "NIST", homepage: "https://www.nist.gov", excerpt: "Measured reliability and risk." }] },
    { id: "b-rebuttal", kind: "rebuttal", owner: "b", text: "The measurable risk is the answer to the abstract claim", round: 2, targets: ["a-claim"] },
  );
  graph.edges.push(
    { from: "b-cited", to: "b-claim", relation: "supports" },
    { from: "b-rebuttal", to: "a-claim", relation: "rebuts" },
  );
  return graph;
}

describe("observable assessment", () => {
  it("uses explicit graph-feature composition and attaches evidence to every component", () => {
    const assessment = assessArgumentGraph(groundedGraph(), { extractionSource: "human", extractionConfidence: 1 });
    expect(assessment.status).toBe("scored");
    expect(assessment.winner).toBe("a");
    expect(assessment.scores.a).toBeGreaterThan(assessment.scores.b ?? -1);
    expect(Object.values(assessment.scoreComposition.weights).reduce((sum, weight) => sum + weight, 0)).toBe(100);
    expect(assessment.sideScores.a.components.every((component) => component.evidence.length > 0)).toBe(true);
    expect(assessment.sideScores.b.components.every((component) => component.evidence.length > 0)).toBe(true);
    expect(assessment.sideScores.a.components.some((component) => component.id === "evidenceQuality" && component.evidence.some((ref) => ref.id === "a-evidence"))).toBe(true);
    expect(assessment.features.a.claimsMade.value).toBe(1);
    expect(assessment.features.a.claimsDirectlySupported.value).toBe(1);
    expect(assessment.features.a.evidenceActuallyCited.value).toBe(1);
    expect(assessment.features.a.directRebuttals.value).toBeGreaterThan(0);
    expect(assessment.features.b.unsupportedAssertions.value).toBe(1);
  });

  it("returns insufficient_evidence instead of inventing a score", () => {
    const assessment = assessArgumentGraph({
      nodes: [{ id: "c1", kind: "claim", owner: "a", text: "A bare assertion", round: 1 }],
      edges: [], dropped: [], contradictions: [], concessions: [], fallacies: [],
      evidenceStats: { total: 0, byOwner: { a: 0, b: 0, ai: 0 }, byStrength: { anecdotal: 0, general: 0, cited: 0, strong: 0 }, unsupportedClaimIds: ["c1"] },
      impactComparison: null,
    });
    expect(assessment.status).toBe("insufficient_evidence");
    expect(assessment.winner).toBe("tie");
    expect(assessment.scores.a).toBeNull();
    expect(assessment.scores.b).toBeNull();
    expect(assessment.uncertainty.some((item) => /insufficient|fewer|no independently/i.test(item))).toBe(true);
  });

  it("treats a graph with no observable claims on one side as insufficient evidence", () => {
    const graph: ArgGraph = {
      nodes: [
        { id: "a-claim-1", kind: "claim", owner: "a", text: "Renewables lower household electricity costs", round: 1 },
        { id: "a-claim-2", kind: "claim", owner: "a", text: "Storage costs are falling fast", round: 2 },
        { id: "a-evidence", kind: "evidence", owner: "a", text: "Lazard LCOE reports solar at $24/MWh, lower than new gas", round: 1, evidenceStrength: "cited", citations: [{ sourceName: "Lazard", homepage: "https://www.lazard.com" }] },
      ],
      edges: [{ from: "a-evidence", to: "a-claim-1", relation: "supports" }],
      dropped: [],
      contradictions: [],
      concessions: [],
      fallacies: [],
      evidenceStats: { total: 1, byOwner: { a: 1, b: 0, ai: 0 }, byStrength: { anecdotal: 0, general: 0, cited: 1, strong: 0 }, unsupportedClaimIds: [] },
      impactComparison: null,
    };
    const assessment = assessArgumentGraph(graph, { extractionSource: "human", extractionConfidence: 1 });
    expect(assessment.status).toBe("insufficient_evidence");
    expect(assessment.scores.a).toBeNull();
    expect(assessment.scores.b).toBeNull();
    expect(assessment.winner).toBe("tie");
    expect(assessment.rationale).not.toContain("null");
    expect(assessment.decidingFactor).not.toMatch(/score gap is 0/);
    expect(assessment.uncertainty.some((item) => /Player B has no observable claims to score/.test(item))).toBe(true);

    const verdict = finalizePvpAssessment({ argGraph: graph }, { extractionSource: "human", extractionConfidence: 1 });
    expect(verdict.scoreStatus).toBe("insufficient_evidence");
    expect(verdict.playerAScore).toBe(0);
    expect(verdict.playerBScore).toBe(0);
  });

  it("records every confident deterministic fallacy in the graph, matching the feature count", () => {
    const graph: ArgGraph = {
      nodes: [
        { id: "a-claim", kind: "claim", owner: "a", text: "Either we ban cars or the planet dies. But what about planes?", round: 1 },
        { id: "b-claim", kind: "counterclaim", owner: "b", text: "Banning cars is too costly for rural households", round: 1 },
        { id: "b-evidence", kind: "evidence", owner: "b", text: "Rural travel surveys show long commutes", round: 1, evidenceStrength: "general" },
      ],
      edges: [{ from: "b-evidence", to: "b-claim", relation: "supports" }],
      dropped: [],
      contradictions: [],
      concessions: [],
      fallacies: [],
      evidenceStats: { total: 1, byOwner: { a: 0, b: 1, ai: 0 }, byStrength: { anecdotal: 0, general: 1, cited: 0, strong: 0 }, unsupportedClaimIds: [] },
      impactComparison: null,
    };
    const assessment = assessArgumentGraph(graph, { extractionSource: "human", extractionConfidence: 1 });
    const recorded = assessment.graph.fallacies.filter((item) => item.nodeId === "a-claim").map((item) => item.fallacy).sort();
    expect(recorded).toEqual(["false_dilemma", "whataboutism"]);
    expect(assessment.features.a.confidentlyDetectableFallacies.value).toBe(2);
  });

  it("is invariant to swapping side ownership while preserving arguments", () => {
    const original = assessArgumentGraph(groundedGraph(), { extractionSource: "human", extractionConfidence: 1 });
    const swapped = assessArgumentGraph(swapGraphSides(groundedGraph()), { extractionSource: "human", extractionConfidence: 1 });
    expect(swapped.winner).toBe("b");
    expect(swapped.scores.a).toBe(original.scores.b);
    expect(swapped.scores.b).toBe(original.scores.a);
    expect(swapped.features.a.claimsMade.value).toBe(original.features.b.claimsMade.value);
    expect(swapped.features.b.evidenceActuallyCited.value).toBe(original.features.a.evidenceActuallyCited.value);
  });

  it("does not reward eloquent unsupported nonsense over concise cited evidence", () => {
    const assessment = assessArgumentGraph(eloquentNonsenseGraph(), { extractionSource: "human", extractionConfidence: 1 });
    expect(assessment.status).toBe("scored");
    expect(assessment.winner).toBe("b");
    expect(assessment.features.a.unsupportedAssertions.value).toBeGreaterThan(0);
    expect(assessment.features.b.evidenceActuallyCited.value).toBe(1);
  });

  it("does not turn verbosity or repeated source names into extra quality", () => {
    const base = assessArgumentGraph(groundedGraph(), { extractionSource: "human", extractionConfidence: 1 });
    const verbose = groundedGraph();
    verbose.nodes = verbose.nodes.map((node) => ({ ...node, text: `${node.text} Indeed, this is unequivocally decisive and beyond reasonable dispute.` }));
    const wordy = assessArgumentGraph(verbose, { extractionSource: "human", extractionConfidence: 1 });
    expect(wordy.scores.a).toBe(base.scores.a);
    expect(wordy.scores.b).toBe(base.scores.b);

    const repeated = groundedGraph();
    const evidence = repeated.nodes.find((node) => node.id === "a-evidence")!;
    evidence.citations = [
      ...(evidence.citations ?? []),
      { sourceName: "Lazard", homepage: "https://www.lazard.com", excerpt: "The same source repeated." },
    ];
    const repeatedAssessment = assessArgumentGraph(repeated, { extractionSource: "human", extractionConfidence: 1 });
    expect(repeatedAssessment.scores.a).toBe(base.scores.a);

    const extraSource = groundedGraph();
    extraSource.nodes.push({
      id: "a-evidence-2",
      kind: "evidence",
      owner: "a",
      text: "Lazard LCOE reports solar at $24/MWh, lower than new gas",
      round: 1,
      evidenceStrength: "cited",
      citations: [{ sourceName: "Lazard", homepage: "https://www.lazard.com" }],
    });
    extraSource.edges.push({ from: "a-evidence-2", to: "a-claim", relation: "supports" });
    const extraSourceAssessment = assessArgumentGraph(extraSource, { extractionSource: "human", extractionConfidence: 1 });
    expect(extraSourceAssessment.scores.a).toBe(base.scores.a);
  });

  it("recomputes model-supplied counts and ignores arbitrary impact numbers", () => {
    const enriched = enrichObservableGraph(groundedGraph());
    expect(enriched.evidenceStats.total).toBe(2);
    expect(enriched.evidenceStats.byOwner.a).toBe(1);
    const assessment = assessArgumentGraph(groundedGraph(), { extractionSource: "llm" });
    expect(assessment.graph.impactComparison?.a).not.toBe(90);
    expect(assessment.extraction.uncertainty.some((item) => /LLM/i.test(item))).toBe(true);
  });

  it.each([
    ["Nature provides clean water.", false],
    ["The Nature of this decision is political.", false],
    ["The study published in Nature measured water quality.", true],
    ["Nature reports declining water quality.", true],
  ])("requires journal context for Nature: %s", (userMessage, cited) => {
    const graph = assessTurn({ userMessage, opponentMessage: "", round: 1 }).graph;
    expect(graph.nodes.some((node) => node.citations?.some((citation) => citation.sourceName === "Nature"))).toBe(cited);
  });

  it("does not fabricate citations from ordinary words like who or nature", () => {
    const graph = assessTurn({
      userMessage: "Who pays for climate adaptation? People who exercise live longer; human nature resists change.",
      opponentMessage: "Adaptation costs are real and rising.",
      round: 1,
    }).graph;
    const citations = graph.nodes.flatMap((node) => node.citations ?? []);
    expect(citations).toEqual([]);

    const genuine = assessTurn({
      userMessage: "The WHO reports malaria vaccine rollouts cut child mortality.",
      opponentMessage: "Rollout costs remain prohibitive.",
      round: 1,
    }).graph;
    const whoCitations = genuine.nodes.flatMap((node) => node.citations ?? []);
    expect(whoCitations.some((citation) => citation.sourceName === "WHO")).toBe(true);
  });
});

