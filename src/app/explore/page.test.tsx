import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// The Explore page is an async server component; stub the viewer, the feed
// query and the async app shell so the page's own markup renders statically.
const state = vi.hoisted(() => ({
  items: [] as Array<Record<string, unknown>>,
  user: null as null | { id: string },
}));

vi.mock("@/components/AppShell", () => ({
  default: ({ children }: { children: React.ReactNode }) => createElement("div", { "data-testid": "app-shell" }, children),
}));
vi.mock("@/lib/currentViewer", () => ({
  getCurrentUser: async () => state.user,
}));
vi.mock("@/lib/explore", () => ({
  listExplore: async () => state.items,
}));

import ExplorePage, { metadata as exploreMetadata } from "./page";

function item(id: string) {
  return {
    kind: "solo",
    id,
    topicTitle: "Should the voting age be lowered to sixteen?",
    publishedAt: "2026-12-23T10:00:00.000Z",
    for: { name: "Sam", ai: false, excerpt: "A first reason." },
    against: { name: "AI opponent", ai: true, excerpt: "A reply." },
    votes: { for: 2, against: 1 },
    myVote: null,
    isParticipant: false,
  };
}

describe("explore page", () => {
  it("gives a visitor on the empty feed a way to try today's motion", async () => {
    state.items = [];
    state.user = null;
    const html = renderToStaticMarkup(await ExplorePage());
    expect(html).toContain('data-testid="explore-empty"');
    expect(html).toContain("Try today&#x27;s motion");
    expect(html).toContain('href="/"');
    expect(html).toContain("No account needed to try it.");
  });

  it("offers a signed-out reader the same way in after the feed", async () => {
    state.items = [item("2f1c6f4e-8d2a-4b8e-9c1a-0d6c3f8e5b21")];
    state.user = null;
    const html = renderToStaticMarkup(await ExplorePage());
    expect(html).toContain('data-testid="explore-feed"');
    expect(html).toContain('data-testid="explore-your-turn"');
    expect(html).toContain("Try today&#x27;s motion");
  });

  it("does not show the signed-out card to a signed-in reader", async () => {
    state.items = [item("2f1c6f4e-8d2a-4b8e-9c1a-0d6c3f8e5b21")];
    state.user = { id: "user-1" };
    const html = renderToStaticMarkup(await ExplorePage());
    expect(html).toContain('data-testid="explore-feed"');
    expect(html).not.toContain('data-testid="explore-your-turn"');
  });

  it("gives the Explore feed its own link preview", () => {
    expect(exploreMetadata.openGraph.title).toBe("Explore debates · Daily Debate");
    expect(exploreMetadata.openGraph.description).toContain("Finished debates their debaters chose to share");
    expect(exploreMetadata.openGraph.url).toBe("/explore");
  });
});
