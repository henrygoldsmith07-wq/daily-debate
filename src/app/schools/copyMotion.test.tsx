import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// The schools page is an async server component. Render it directly with the
// database check and today's topic stubbed, the way the login page test does:
// no browser, no database, no network.
vi.mock("@/lib/backend/env", () => ({ isDatabaseConfigured: () => true }));
vi.mock("@/lib/dailyTopic", () => ({
  getTodayTopic: async () => ({
    id: "topic-1",
    topic_date: "2026-12-23",
    title: "Should the voting age be lowered to sixteen?",
    prompt: "Make the case for or against lowering the voting age.",
    category: "Civic life",
    sources: [],
    created_at: "2026-12-23T00:00:00.000Z",
  }),
}));

import SchoolsPage from "./page";
import CopyMotionButton from "@/components/CopyMotionButton";

describe("copy today's motion", () => {
  it("renders the copy button beside the board's start link", async () => {
    const html = renderToStaticMarkup(await SchoolsPage());
    expect(html).toContain('data-testid="copy-motion"');
    expect(html).toMatch(/Copy today(?:&#x27;|’)s motion/);
    expect(html).toContain("schools-board-actions");
  });

  it("announces the copy result in a polite live region", () => {
    const html = renderToStaticMarkup(<CopyMotionButton motion="Should the voting age be lowered to sixteen?" />);
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
  });
});
