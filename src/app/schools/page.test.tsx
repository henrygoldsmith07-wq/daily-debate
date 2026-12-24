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

import SchoolsPage, { metadata } from "./page";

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

  it("carries FAQ and free-app structured data that matches the visible page", async () => {
    const html = await render();
    const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    expect(match).not.toBeNull();
    const data = JSON.parse(match![1]) as Array<Record<string, unknown>>;
    const faq = data.find((item) => item["@type"] === "FAQPage") as
      | { mainEntity: Array<{ name: string }> }
      | undefined;
    const app = data.find((item) => item["@type"] === "SoftwareApplication") as
      | { offers: { price: string }; url: string; applicationCategory: string }
      | undefined;
    expect(faq).toBeDefined();
    expect(app).toBeDefined();
    for (const question of faq!.mainEntity.map((item) => item.name)) {
      expect(html).toContain(question);
    }
    expect(app!.offers.price).toBe("0");
    expect(app!.applicationCategory).toBe("EducationalApplication");
    expect(app!.url).toMatch(/\/schools$/);
  });

  it("offers a colleague-share mailto link that opens a draft and sends nothing itself", async () => {
    const html = await render();
    expect(html).toContain('href="mailto:?subject=Daily%20Debate%20for%20schools%20and%20debate%20clubs');
  });

  it("gives a shared schools link its own preview instead of the home tagline", () => {
    expect(metadata.openGraph?.title).toBe("For schools and debate clubs · Daily Debate");
    expect(String(metadata.openGraph?.description)).toContain("daily reasoning starter for a class or debate club");
    expect(metadata.openGraph?.url).toBe("/schools");
    expect(metadata.twitter?.title).toBe("For schools and debate clubs · Daily Debate");
  });
});
