import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { sourcesForDebate } from "@/lib/debateSources";
import { emptyGraph } from "@/lib/argGraph";
import DebateSources from "./DebateSources";

const graph = {
  ...emptyGraph(),
  nodes: [
    {
      id: "e1",
      kind: "evidence" as const,
      owner: "a" as const,
      text: "Costs fell.",
      round: 1,
      citations: [{ sourceName: "NREL", homepage: "https://www.nrel.gov" }],
    },
    {
      id: "e2",
      kind: "evidence" as const,
      owner: "ai" as const,
      text: "Unsafe citation.",
      round: 2,
      citations: [{ sourceName: "Local note", homepage: "javascript:alert(1)" }],
    },
  ],
};

describe("DebateSources", () => {
  it("renders cited sources with safe links and honest counts", () => {
    const html = renderToStaticMarkup(<DebateSources sources={sourcesForDebate(graph)} />);
    expect(html).toContain("Sources in this debate");
    expect(html).toContain('href="https://www.nrel.gov/"');
    expect(html).toContain("NREL");
    expect(html).toContain("Local note");
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain("cited in 1 point");
    expect(html).toContain("not a fact-check");
  });

  it("renders nothing when the debate cited no sources", () => {
    expect(renderToStaticMarkup(<DebateSources sources={[]} />)).toBe("");
  });
});
