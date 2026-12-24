import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/backend/env", () => ({ isDatabaseConfigured: () => false }));
vi.mock("@/lib/dailyTopic", () => ({ getTodayTopic: async () => null }));

import { generateMetadata } from "./page";

describe("shared result page metadata", () => {
  it("keeps the app name out of the template so the tab does not read Daily Debate twice", async () => {
    const meta = await generateMetadata({ searchParams: Promise.resolve({ n: "12", s: "f", g: "apd", r: "1" }) });
    expect(meta.title).toEqual({ absolute: "Daily Debate #12" });
  });

  it("uses the plain app name when there is no card", async () => {
    const meta = await generateMetadata({ searchParams: Promise.resolve({}) });
    expect(meta.title).toEqual({ absolute: "Daily Debate" });
  });
});
