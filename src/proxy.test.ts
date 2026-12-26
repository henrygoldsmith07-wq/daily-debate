import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";
import { SESSION_COOKIE } from "./lib/backend/session";
import sitemap from "./app/sitemap";

describe("routing proxy", () => {
  it.each([
    "/",
    "/login",
    "/api/daily-topic",
    "/challenge/abc234",
    "/research",
    "/schools",
    "/metrics",
    "/benchmark",
    "/s?n=71&s=a&g=apd&r=1",
    "/explore",
    "/explore/solo/2f1c6f4e-8d2a-4b8e-9c1a-0d6c3f8e5b21",
  ])("allows public route %s", (path) => {
    const response = proxy(new NextRequest(`https://daily-debate.test${path}`));

    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("opens every sitemap path to a signed-out visitor", () => {
    // The sitemap promises crawlers and guests that each listed page returns
    // 200 without an account. /schools shipped in the sitemap while the proxy
    // still sent it to the sign-in wall, so the page was unreachable to the
    // schools and clubs it was written for.
    for (const entry of sitemap()) {
      const path = new URL(entry.url).pathname;
      const response = proxy(new NextRequest(`https://daily-debate.test${path}`));

      expect(response.status, path).toBe(200);
      expect(response.headers.get("x-middleware-next"), path).toBe("1");
    }
  });

  it("does not open look-alike paths when it opens Explore", () => {
    const response = proxy(new NextRequest("https://daily-debate.test/explorer"));

    expect(response.status).toBe(307);
  });

  it("redirects a protected page when the session cookie is absent", () => {
    const response = proxy(new NextRequest("https://daily-debate.test/history"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "https://daily-debate.test/login?reason=sign-in-required&next=%2Fhistory",
    );
  });

  it("preserves a protected internal path and query for post-login return", () => {
    const response = proxy(new NextRequest("https://daily-debate.test/progress?view=skills"));

    expect(response.headers.get("location")).toBe(
      "https://daily-debate.test/login?reason=sign-in-required&next=%2Fprogress%3Fview%3Dskills",
    );
  });

  it("allows a protected page when a session cookie is present", () => {
    const request = new NextRequest("https://daily-debate.test/history", {
      headers: { cookie: `${SESSION_COOKIE}=opaque-session-token` },
    });

    const response = proxy(request);

    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});
