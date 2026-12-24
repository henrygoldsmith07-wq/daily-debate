import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// The app shell is an async server component; stub the viewer, the profile,
// the sign-out action and the router hooks so the signed-in frame renders
// statically.
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
vi.mock("@/lib/currentViewer", () => ({
  getCurrentUser: async () => ({ id: "user-1" }),
  getProfileSummary: async () => ({
    total_points: 120,
    level: 2,
    current_streak: 3,
    longest_streak: 5,
    last_activity_date: "2026-12-23",
    timezone: "Europe/London",
    timezone_initialized_at: "2026-12-01T00:00:00.000Z",
    streak_freeze_used_on: null,
    streak: { state: "practised_today", streak: 3, frozenDay: null },
  }),
}));
vi.mock("@/app/login/actions", () => ({ signOut: async () => {} }));

import AppShell from "./AppShell";

describe("signed-in app shell", () => {
  it("links to the schools and clubs page from the sidebar and the mobile sheet", async () => {
    const html = renderToStaticMarkup(await AppShell({ children: <p>Today</p> }));
    expect(html).toContain("Today");
    expect(html).toContain('href="/schools"');
    expect(html).toContain("For schools and clubs");
  });
});
