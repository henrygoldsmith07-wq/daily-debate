import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// The signed-out app shell is an async server component; stub the viewer and
// the sign-out action the way the login page test stubs its server actions.
vi.mock("@/lib/currentViewer", () => ({
  getCurrentUser: async () => null,
  getProfileSummary: async () => null,
}));
vi.mock("@/app/login/actions", () => ({ signOut: async () => {} }));

import AppShell from "./AppShell";
import PublicFooter from "./PublicFooter";

describe("public footer", () => {
  it("carries the legal routes, the schools and clubs link and the trust page", () => {
    const html = renderToStaticMarkup(<PublicFooter />);
    expect(html).toContain('data-testid="public-footer"');
    expect(html).toContain('href="/schools"');
    expect(html).toContain("For schools and clubs");
    expect(html).toContain('href="/research"');
    expect(html).toContain("How judging is checked");
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
  });

  it("renders in the signed-out app shell used by Explore, metrics, research and benchmark", async () => {
    const html = renderToStaticMarkup(await AppShell({ children: <p>Public page</p> }));
    expect(html).toContain("Public page");
    expect(html).toContain('data-testid="public-footer"');
    expect(html).toContain('href="/research"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
  });
});
