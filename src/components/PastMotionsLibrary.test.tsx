import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { PastMotion } from "@/lib/pastMotions";
import PastMotionsLibrary from "./PastMotionsLibrary";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

const motion = (id: string, over: Partial<PastMotion> = {}): PastMotion => ({
  id,
  day: "2026-11-20",
  title: `Motion ${id}`,
  category: null,
  debated: false,
  activeDebateId: null,
  ...over,
});

const motions = [
  motion("a", { title: "Should cities ban cars?", category: "Environment", debated: true }),
  motion("b", { title: "Is homework useful?", category: "Education", activeDebateId: "d1" }),
  motion("c", { title: "Should cars be taxed?" }),
];

describe("PastMotionsLibrary", () => {
  it("renders a GET filter form with the URL values and only the matching motions", () => {
    const html = renderToStaticMarkup(<PastMotionsLibrary motions={motions} query="cars" category="Environment" />);
    expect(html).toContain('method="get"');
    expect(html).toContain('role="search"');
    expect(html).toContain('name="q"');
    expect(html).toContain('value="cars"');
    expect(html).toContain('name="category"');
    expect(html).toContain('value="Education"');
    expect(html).toContain("Showing 1 of 3 motions");
    expect(html).toContain("Should cities ban cars?");
    expect(html).not.toContain("Is homework useful?");
    expect(html).toContain("Debated");
    expect(html).toContain('data-testid="past-motion-for"');
    expect(html).toContain("Clear");
  });

  it("shows every motion with no count prefix or clear link when unfiltered", () => {
    const html = renderToStaticMarkup(<PastMotionsLibrary motions={motions} />);
    expect(html).toContain("3 motions");
    expect(html).not.toContain("Showing");
    expect(html).not.toContain("Clear the filter");
    expect((html.match(/data-testid="past-motion"/g) ?? []).length).toBe(3);
  });

  it("falls back to All categories when the URL category is unknown", () => {
    const html = renderToStaticMarkup(<PastMotionsLibrary motions={motions} category="Nonexistent" />);
    expect(html).toContain("3 motions");
    expect(html).toContain("All categories");
  });

  it("gives an honest empty state and a way to clear a no-match search", () => {
    const html = renderToStaticMarkup(<PastMotionsLibrary motions={motions} query="space travel" />);
    expect(html).toContain("Showing 0 of 3 motions");
    expect(html).toContain("No past motions match that search.");
    expect(html).toContain("Clear the filter");
    expect(html).not.toContain('data-testid="past-motion"');
  });
});
