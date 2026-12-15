import { describe, expect, it } from "vitest";
import { emptyGraph, type ArgGraph } from "./argGraph";
import { rebuttalCoverageFor, userAnsweredIds } from "./opportunity";
import { ROUND_FLOW_NOTE, roundFlowFor } from "./roundFlow";

function sampleGraph(): ArgGraph {
  const base = emptyGraph();
  return {
    ...base,
    nodes: [
      { id: "o1", kind: "claim", owner: "ai", text: "Solar is too expensive.", round: 1 },
      { id: "u1", kind: "claim", owner: "a", text: "Costs have fallen.", round: 1 },
      { id: "o2", kind: "counterclaim", owner: "ai", text: "Storage erases the saving.", round: 2 },
      { id: "r2", kind: "rebuttal", owner: "a", text: "Storage cost is spread over years.", round: 2, targets: ["o1"] },
      { id: "u2", kind: "claim", owner: "a", text: "Households keep the benefit.", round: 2 },
      { id: "o3", kind: "claim", owner: "ai", text: "A last-round point.", round: 3 },
      { id: "u3", kind: "claim", owner: "a", text: "Weighing both factors.", round: 3 },
      // Malformed answers that must never manufacture coverage.
      { id: "e2", kind: "evidence", owner: "a", text: "A cited study.", round: 2 },
      { id: "early", kind: "rebuttal", owner: "a", text: "Too early to answer.", round: 1, targets: ["o2"] },
    ],
    edges: [{ from: "e2", to: "o2", relation: "counters" }],
    evidenceStats: {
      ...base.evidenceStats,
      total: 1,
      byOwner: { a: 1, b: 0, ai: 0 },
      unsupportedClaimIds: ["u1"],
    },
  };
}

describe("roundFlowFor", () => {
  it("groups opposing arguments by round with answered, dropped and no-chance marks", () => {
    const flow = roundFlowFor(sampleGraph());
    expect(flow.groups.map((g) => g.round)).toEqual([1, 2, 3]);
    const rows = flow.groups.flatMap((g) => g.opponent);
    expect(rows.map((r) => [r.nodeId, r.status])).toEqual([
      ["o1", "answered"],
      ["o2", "dropped"],
      ["o3", "no-chance"],
    ]);
    expect(rows[0].answers.map((a) => a.text)).toEqual(["Storage cost is spread over years."]);
    expect(rows[1].answers).toEqual([]);
  });

  it("never credits an answer the canonical rebuttal rule rejects", () => {
    const graph = sampleGraph();
    const flow = roundFlowFor(graph);
    // Evidence cannot answer, and a round-1 rebuttal cannot target a round-2 move.
    expect(flow.groups[1].opponent[0].status).toBe("dropped");
    expect(flow.groups[1].opponent[0].answers).toEqual([]);
    const answeredFromFlow = new Set(
      flow.groups.flatMap((g) => g.opponent).filter((r) => r.status === "answered").map((r) => r.nodeId),
    );
    expect([...answeredFromFlow].sort()).toEqual([...userAnsweredIds(graph, "a")].sort());
  });

  it("shows the same counts and coverage as the canonical rebuttal reading", () => {
    const graph = sampleGraph();
    const flow = roundFlowFor(graph);
    expect(flow.summary).toEqual({
      opportunities: 2,
      answered: 1,
      dropped: 1,
      noChance: 1,
      coverage: 0.5,
      ownClaims: 3,
      unsupportedOwnClaims: 1,
    });
    expect(flow.summary.coverage).toBe(rebuttalCoverageFor(graph, "a").value);
    expect(flow.note).toBe(ROUND_FLOW_NOTE);
    expect(flow.note).toContain("no later turn");
  });

  it("marks the learner's own claims from the canonical unsupported set", () => {
    const own = roundFlowFor(sampleGraph()).groups.flatMap((g) => g.own);
    expect(own.map((r) => [r.nodeId, r.supported])).toEqual([
      ["u1", false],
      ["u2", true],
      ["u3", true],
    ]);
  });

  it("renders an empty, honest sheet when no graph was recorded", () => {
    const flow = roundFlowFor(emptyGraph());
    expect(flow.groups).toEqual([]);
    expect(flow.summary).toEqual({
      opportunities: 0,
      answered: 0,
      dropped: 0,
      noChance: 0,
      coverage: null,
      ownClaims: 0,
      unsupportedOwnClaims: 0,
    });
  });

  it("treats any non-learner owner as the opposing side", () => {
    const graph = sampleGraph();
    graph.nodes = graph.nodes.map((n) => (n.owner === "ai" ? { ...n, owner: "b" as const } : n));
    const rows = roundFlowFor(graph).groups.flatMap((g) => g.opponent);
    expect(rows.map((r) => r.status)).toEqual(["answered", "dropped", "no-chance"]);
  });
});
