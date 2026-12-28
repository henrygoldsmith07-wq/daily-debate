import { describe, expect, it } from "vitest";
import { DEFAULT_SITE_ORIGIN, siteOrigin } from "./siteOrigin";

describe("siteOrigin", () => {
  it("prefers an explicit APP_BASE_URL and normalises it to an origin", () => {
    expect(siteOrigin({ APP_BASE_URL: "https://debate.example.com/some/path" })).toBe("https://debate.example.com");
  });

  it("ignores a malformed or non-http explicit value and falls through", () => {
    expect(siteOrigin({ APP_BASE_URL: "not a url", VERCEL_URL: "preview-123.vercel.app" })).toBe(
      "https://preview-123.vercel.app",
    );
    expect(siteOrigin({ APP_BASE_URL: "ftp://example.com", NODE_ENV: "production" })).toBe(DEFAULT_SITE_ORIGIN);
  });

  it("uses the Vercel environment before the known production home", () => {
    expect(siteOrigin({ VERCEL_PROJECT_PRODUCTION_URL: "daily-debate-brown.vercel.app" })).toBe(
      "https://daily-debate-brown.vercel.app",
    );
    expect(siteOrigin({ VERCEL_URL: "https://preview-123.vercel.app/" })).toBe("https://preview-123.vercel.app");
  });

  it("reduces a Vercel URL that carries a path to its origin", () => {
    expect(siteOrigin({ VERCEL_URL: "preview-123.vercel.app/some/path" })).toBe("https://preview-123.vercel.app");
    expect(siteOrigin({ VERCEL_PROJECT_PRODUCTION_URL: "https://daily-debate-brown.vercel.app/foo?x=1" })).toBe(
      "https://daily-debate-brown.vercel.app",
    );
  });

  it("ignores a malformed Vercel value and falls through", () => {
    expect(siteOrigin({ VERCEL_URL: "not a url", NODE_ENV: "production" })).toBe(DEFAULT_SITE_ORIGIN);
  });

  it("falls back to localhost outside production and the known home in production", () => {
    expect(siteOrigin({ NODE_ENV: "development" })).toBe("http://localhost:3000");
    expect(siteOrigin({ NODE_ENV: "production" })).toBe(DEFAULT_SITE_ORIGIN);
    expect(siteOrigin({})).toBe("http://localhost:3000");
  });
});
