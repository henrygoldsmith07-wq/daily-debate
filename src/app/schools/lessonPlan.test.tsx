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

describe("schools lesson plan", () => {
  it("gives a teacher a ten-minute lesson plan around the four-minute practice", async () => {
    const html = renderToStaticMarkup(await SchoolsPage());
    expect(html).toContain('aria-labelledby="schools-lesson"');
    expect(html).toContain("Run it in your next lesson");
    expect(html).toContain("0–2 min · Put the motion in front of the class");
    expect(html).toContain("2–6 min · Three rounds on their own device");
    expect(html).toContain("6–8 min · Pairs compare the one move to fix");
    expect(html).toContain("8–10 min · Two volunteers read their repaired move");
    // The plan stays honest about what the app does: no accounts, no setup.
    expect(html).toContain("No accounts, no setup.");
  });
});
