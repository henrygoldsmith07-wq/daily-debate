import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// The schools page is an async server component. Render it directly with the
// database check and today's topic stubbed, the way the login page test does:
// no browser, no database, no network.
const flags = vi.hoisted(() => ({ configured: true }));

vi.mock("@/lib/backend/env", () => ({ isDatabaseConfigured: () => flags.configured }));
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

async function render(): Promise<string> {
  return renderToStaticMarkup(await SchoolsPage());
}

afterEach(() => {
  flags.configured = true;
});

describe("schools and clubs page", () => {
  it("shows today's real motion on the board and links to the free practice", async () => {
    const html = await render();
    expect(html).toContain('data-testid="schools-board"');
    expect(html).toMatch(/Today(?:&#x27;|')s board/);
    expect(html).toContain("Should the voting age be lowered to sixteen?");
    expect(html).toContain("Civic life");
    expect(html).toMatch(/Start today(?:&#x27;|')s debate/);
    expect(html).toMatch(/Try today(?:&#x27;|')s motion/);
    expect(html).toContain('href="/login?mode=signup"');
  });

  it("states the honest price and what is not built yet", async () => {
    const html = await render();
    expect(html).toContain("Free today.");
    expect(html).toContain("There is no paid plan yet.");
    expect(html).toContain("teacher dashboard");
    expect(html).not.toMatch(/£\d|\$\d|per month|\/mo\b/);
  });

  it("states the validation limit and privacy facts without inventing claims", async () => {
    const html = await render();
    expect(html).toContain("has not passed its quality gates yet");
    expect(html).toContain("practice feedback, not");
    expect(html).toContain("never leaves the device");
    expect(html).toContain("No ads, no third-party analytics");
  });

  it("renders the enquiry form with labelled fields when the database is configured", async () => {
    const html = await render();
    expect(html).toContain('data-testid="school-enquiry-form"');
    expect(html).toContain('name="name"');
    expect(html).toContain('name="role"');
    expect(html).toContain('name="organisation"');
    expect(html).toContain('name="email"');
    expect(html).toContain("Send enquiry");
  });

  it("shows an honest unavailable state instead of a dead form when the database is missing", async () => {
    flags.configured = false;
    const html = await render();
    expect(html).toContain('data-testid="school-enquiry-unavailable"');
    expect(html).not.toContain('data-testid="school-enquiry-form"');
  });
});
