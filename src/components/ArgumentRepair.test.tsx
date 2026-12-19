import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ArgumentRepair, { RewriteDiff } from "./ArgumentRepair";
import type { ArgGraph } from "@/lib/argGraph";
import type { RepairTarget } from "@/lib/argumentRepair";

describe("ArgumentRepair", () => {
  it("links the repair textarea to its character counter", () => {
    const target = { kind: "unsupported_claim", title: "T", prompt: "P" } as unknown as RepairTarget;
    const html = renderToStaticMarkup(
      <ArgumentRepair graph={{} as ArgGraph} presetTarget={target} />,
    );
    expect(html).toContain('aria-describedby="repair-draft-count"');
    expect(html).toContain('id="repair-draft-count"');
  });

  it("does not offer help before a failed attempt", () => {
    const target = { kind: "unsupported_claim", title: "T", prompt: "P" } as unknown as RepairTarget;
    const html = renderToStaticMarkup(
      <ArgumentRepair graph={{} as ArgGraph} presetTarget={target} />,
    );
    expect(html).not.toContain('data-testid="repair-help"');
    expect(html).not.toContain("reveal-help-");
  });

  it("does not offer a rewrite comparison before an attempt", () => {
    const target = { kind: "unsupported_claim", title: "T", prompt: "P" } as unknown as RepairTarget;
    const html = renderToStaticMarkup(
      <ArgumentRepair graph={{} as ArgGraph} presetTarget={target} />,
    );
    expect(html).not.toContain('data-testid="repair-rewrite"');
  });

  it("quotes the source move in the house serif artifact treatment", () => {
    const target = {
      kind: "unsupported_claim",
      title: "T",
      prompt: "P",
      sourceText: "Everyone knows nuclear is dangerous.",
    } as unknown as RepairTarget;
    const html = renderToStaticMarkup(
      <ArgumentRepair graph={{} as ArgGraph} presetTarget={target} />,
    );
    // Same quoted-material pattern as the guest arena and the debate room.
    expect(html).toContain('class="repair-target-text"');
    expect(html).toContain("Everyone knows nuclear is dangerous.");
  });
});

describe("RewriteDiff", () => {
  it("marks the words that changed and leaves kept words unmarked", () => {
    const html = renderToStaticMarkup(
      <RewriteDiff
        original="Cities should scrap parking minimums."
        rewrite="Cities should scrap costly parking minimums."
      />,
    );
    expect(html).toContain('data-testid="repair-rewrite"');
    // Boundary spaces stay with the unchanged segments; the mark covers only
    // the changed word.
    expect(html).toContain("<mark>costly</mark>");
    expect(html).toContain("Cities should scrap ");
    expect(html).toContain("parking minimums.");
  });

  it("renders a rewrite identical to the original without inventing a difference", () => {
    const html = renderToStaticMarkup(
      <RewriteDiff original="Same words here." rewrite="Same words here." />,
    );
    expect(html).not.toContain("<mark");
    expect(html).toContain("Same words here.");
  });

  it("falls back to plain text when no original exists to compare with", () => {
    const html = renderToStaticMarkup(<RewriteDiff original="" rewrite="A fresh rewrite." />);
    expect(html).not.toContain("<mark");
    expect(html).toContain("A fresh rewrite.");
  });
});
