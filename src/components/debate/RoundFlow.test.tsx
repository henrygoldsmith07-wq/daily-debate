import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { emptyGraph, type ArgGraph } from "@/lib/argGraph";
import RoundFlow from "./RoundFlow";

function sampleGraph(): ArgGraph {
  return {
    ...emptyGraph(),
    nodes: [
      { id: "o1", kind: "claim", owner: "ai", text: "Opposing claim one.", round: 1 },
      { id: "r2", kind: "rebuttal", owner: "a", text: "My answer to it.", round: 2, targets: ["o1"] },
      { id: "o2", kind: "counterclaim", owner: "ai", text: "Opposing claim two.", round: 2 },
      { id: "u3", kind: "claim", owner: "a", text: "My later claim.", round: 3 },
      { id: "o3", kind: "claim", owner: "ai", text: "Last opposing point.", round: 3 },
    ],
  };
}

describe("RoundFlow", () => {
  it("renders an accessible per-round table with worded statuses, not colour alone", () => {
    const html = renderToStaticMarkup(<RoundFlow graph={sampleGraph()} />);
    expect(html).toContain('data-testid="round-flow"');
    expect(html).toContain('id="round-flow-heading"');
    expect(html).toContain('aria-labelledby="round-flow-heading"');
    expect(html).toContain('data-testid="round-flow-table"');
    expect(html).toContain('scope="col"');
    expect(html).toContain('scope="row"');
    expect(html).toContain("Their argument");
    expect(html).toContain("Your answer");
    expect(html).toContain('data-status="answered"');
    expect(html).toContain('data-status="dropped"');
    expect(html).toContain('data-status="no-chance"');
    expect(html).toContain("Answered");
    expect(html).toContain("Dropped");
    expect(html).toContain("No chance to answer");
    expect(html).toContain("My answer to it.");
    expect(html).toContain("Round 1");
    expect(html).toContain("Round 3");
  });

  it("states the count and the honesty note in the sheet itself", () => {
    const html = renderToStaticMarkup(<RoundFlow graph={sampleGraph()} />).replace(/&#x27;/g, "'");
    expect(html).toContain('data-testid="round-flow-summary"');
    expect(html).toContain("1 answered");
    expect(html).toContain("1 dropped");
    expect(html).toContain("1 with no chance to answer");
    expect(html).toContain('data-testid="round-flow-note"');
    expect(html).toContain("not from a model judging your wording");
  });

  it("quotes both sides' exact words in the house serif, never italic sans", () => {
    const html = renderToStaticMarkup(<RoundFlow graph={sampleGraph()} />);
    expect(html).toContain("quoted-text");
    expect(html).not.toContain("italic");
  });

  it("shows every answer to a claim with its round", () => {
    const graph = sampleGraph();
    graph.nodes.push({ id: "r3", kind: "rebuttal", owner: "a", text: "A second answer.", round: 3, targets: ["o1"] });
    const html = renderToStaticMarkup(<RoundFlow graph={graph} />);
    expect(html).toContain("My answer to it.");
    expect(html).toContain("A second answer.");
    expect(html).toContain("Round 2");
    expect(html).toContain("Round 3");
    expect(html).not.toContain("+1 more");
  });

  it("shows an explicit empty state rather than a blank panel", () => {
    const html = renderToStaticMarkup(<RoundFlow graph={emptyGraph()} />);
    expect(html).toContain('data-testid="round-flow-empty"');
    expect(html).toContain("no flow to show");
    expect(html).not.toContain('data-testid="round-flow-table"');
  });
});
