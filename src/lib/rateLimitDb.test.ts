import { describe, it, expect, vi, beforeEach } from "vitest";

const state = vi.hoisted(() => ({
  row: { new_count: 6, new_reset_at: "not-a-date" } as { new_count: number; new_reset_at: string },
}));

vi.mock("./backend/env", () => ({ isDatabaseConfigured: () => true }));
vi.mock("./backend/server", () => ({
  createServiceClient: () => ({
    rpc: async () => ({ data: [state.row], error: null }),
  }),
}));

import { checkRateLimitKey } from "./rateLimit";

describe("dbRateLimit retry-after", () => {
  beforeEach(() => {
    state.row = { new_count: 6, new_reset_at: "not-a-date" };
  });

  it("falls back to the window when new_reset_at is unparseable instead of returning NaN", async () => {
    const r = await checkRateLimitKey("nan-reset:k", { name: "t", limit: 5, windowMs: 60_000 });
    expect(r.ok).toBe(false);
    expect(r.retryAfterSeconds).toBe(60);
  });

  it("still uses the reset time when new_reset_at is a valid timestamp", async () => {
    state.row = { new_count: 6, new_reset_at: new Date(Date.now() + 30_000).toISOString() };
    const r = await checkRateLimitKey("valid-reset:k", { name: "t", limit: 5, windowMs: 60_000 });
    expect(r.ok).toBe(false);
    expect(r.retryAfterSeconds).toBeGreaterThanOrEqual(28);
    expect(r.retryAfterSeconds).toBeLessThanOrEqual(31);
  });
});
