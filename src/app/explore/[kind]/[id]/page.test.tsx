import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// The Explore debate page is an async server component; stub the viewer, the
// debate query and the async app shell so the page's own markup renders
// statically.
const state = vi.hoisted(() => ({
  user: null as null | { id: string },
}));

vi.mock("@/components/AppShell", () => ({
  default: ({ children }: { children: React.ReactNode }) => createElement("div", { "data-testid": "app-shell" }, children),
}));
vi.mock("@/lib/currentViewer", () => ({
  getCurrentUser: async () => state.user,
}));
vi.mock("@/lib/explore", () => ({
  getExploreDebate: async () => ({
    kind: "solo",
    id: "2f1c6f4e-8d2a-4b8e-9c1a-0d6c3f8e5b21",
    topicTitle: "Should the voting age be lowered to sixteen?",
    publishedAt: "2026-12-23T10:00:00.000Z",
    for: { name: "Sam", ai: false, excerpt: "A first reason." },
    against: { name: "AI opponent", ai: true, excerpt: "A reply." },
    votes: { for: 2, against: 1 },
    myVote: null,
    isParticipant: false,
    turns: [
      { side: "for", speaker: "Sam", round: 1, text: "Sixteen-year-olds pay tax and can work." },
      { side: "against", speaker: "AI opponent", round: 1, text: "Voting is a habit best started as an adult." },
    ],
  }),
}));

import ExploreDebatePage, { generateMetadata } from "./page";

const params = Promise.resolve({ kind: "solo", id: "2f1c6f4e-8d2a-4b8e-9c1a-0d6c3f8e5b21" });

describe("explore debate page", () => {
  it("gives a signed-out reader a way to try today's motion", async () => {
    state.user = null;
    const html = renderToStaticMarkup(await ExploreDebatePage({ params }));
    expect(html).toContain('data-testid="explore-transcript"');
    expect(html).toContain('data-testid="explore-your-turn"');
    expect(html).toContain("Try today&#x27;s motion");
    expect(html).toContain('href="/"');
  });

  it("does not show the signed-out card to a signed-in reader", async () => {
    state.user = { id: "user-1" };
    const html = renderToStaticMarkup(await ExploreDebatePage({ params }));
    expect(html).toContain('data-testid="explore-transcript"');
    expect(html).not.toContain('data-testid="explore-your-turn"');
  });

  it("names the motion once in the tab title, leaving the app suffix to the layout", async () => {
    const meta = await generateMetadata({ params });
    expect(meta.title).toBe("Should the voting age be lowered to sixteen?");
  });
});
