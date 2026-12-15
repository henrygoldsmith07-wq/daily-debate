import { describe, expect, it } from "vitest";
import { emptyGraph, type ArgGraph } from "./argGraph";
import { sourcesForDebate } from "./debateSources";

function graphWith(nodes: ArgGraph["nodes"]): ArgGraph {
  return { ...emptyGraph(), nodes };
}

describe("sourcesForDebate", () => {
  it("returns an empty list without a graph or citations", () => {
    expect(sourcesForDebate(null)).toEqual([]);
    expect(sourcesForDebate(emptyGraph())).toEqual([]);
    expect(
      sourcesForDebate(graphWith([{ id: "c1", kind: "claim", owner: "a", text: "A claim.", round: 1 }])),
    ).toEqual([]);
  });

  it("collapses repeated citations and counts distinct points, not repeats", () => {
    const sources = sourcesForDebate(
      graphWith([
        {
          id: "e1",
          kind: "evidence",
          owner: "a",
          text: "Costs fell.",
          round: 1,
          citations: [
            { sourceName: "NREL", homepage: "https://www.nrel.gov" },
            { sourceName: "NREL", homepage: "https://www.nrel.gov" },
          ],
        },
        {
          id: "e2",
          kind: "evidence",
          owner: "ai",
          text: "Costs did not fall.",
          round: 2,
          citations: [{ sourceName: "NREL", homepage: "https://www.nrel.gov" }],
        },
        {
          id: "e3",
          kind: "evidence",
          owner: "a",
          text: "A different measure.",
          round: 3,
          citations: [{ sourceName: "Brookings", homepage: "https://www.brookings.edu" }],
        },
      ]),
    );
    expect(sources).toEqual([
      { name: "NREL", homepage: "https://www.nrel.gov/", usedBy: 2, owners: ["a", "ai"] },
      { name: "Brookings", homepage: "https://www.brookings.edu/", usedBy: 1, owners: ["a"] },
    ]);
  });

  it("drops blank names and never turns untrusted text into a link", () => {
    const sources = sourcesForDebate(
      graphWith([
        {
          id: "e1",
          kind: "evidence",
          owner: "a",
          text: "Cited.",
          round: 1,
          citations: [
            { sourceName: "   " },
            { sourceName: "Local file", homepage: "javascript:alert(1)" },
            { sourceName: "Relative", homepage: "/internal/path" },
            { sourceName: "Named", homepage: "http://example.org" },
          ],
        },
      ]),
    );
    expect(sources).toEqual([
      { name: "Local file", homepage: null, usedBy: 1, owners: ["a"] },
      { name: "Named", homepage: "http://example.org/", usedBy: 1, owners: ["a"] },
      { name: "Relative", homepage: null, usedBy: 1, owners: ["a"] },
    ]);
  });

  it("uses the first spelling of a source and sorts ties by name", () => {
    const sources = sourcesForDebate(
      graphWith([
        {
          id: "e1",
          kind: "evidence",
          owner: "a",
          text: "One.",
          round: 1,
          citations: [{ sourceName: "Zeta Institute" }],
        },
        {
          id: "e2",
          kind: "evidence",
          owner: "a",
          text: "Two.",
          round: 2,
          citations: [{ sourceName: "Alpha Council" }],
        },
        {
          id: "e3",
          kind: "evidence",
          owner: "a",
          text: "Three.",
          round: 3,
          citations: [{ sourceName: "zeta institute" }],
        },
      ]),
    );
    // Used by two points, so Zeta leads even though its name sorts later.
    expect(sources.map((s) => s.name)).toEqual(["Zeta Institute", "Alpha Council"]);
    expect(sources[0].usedBy).toBe(2);
  });
});
