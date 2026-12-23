import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  configured: true,
  limited: null as Response | null,
  save: vi.fn(async () => true),
}));

vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: vi.fn(async () => h.limited) }));
vi.mock("@/lib/backend/env", () => ({ isDatabaseConfigured: () => h.configured }));
vi.mock("@/lib/schoolEnquiryServer", () => ({ saveSchoolEnquiry: h.save }));

import { POST } from "./route";

const valid = {
  name: "Alex Morgan",
  role: "teacher",
  organisation: "Cardiff High School",
  email: "alex@example.org",
  groupSize: "30 students",
  message: "Year 10 class.",
};

function post(body: unknown) {
  return POST(
    new Request("https://daily-debate.test/api/schools/enquiry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  h.configured = true;
  h.limited = null;
  h.save.mockClear();
  h.save.mockResolvedValue(true);
});

describe("POST /api/schools/enquiry", () => {
  it("stores a valid enquiry", async () => {
    const res = await post(valid);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(h.save).toHaveBeenCalledWith({
      name: "Alex Morgan",
      role: "teacher",
      organisation: "Cardiff High School",
      email: "alex@example.org",
      groupSize: "30 students",
      message: "Year 10 class.",
    });
  });

  it("rejects an invalid enquiry with the field to fix", async () => {
    const res = await post({ ...valid, email: "nope" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Enter a valid email address.", field: "email" });
    expect(h.save).not.toHaveBeenCalled();
  });

  it("answers a filled honeypot as accepted without storing anything", async () => {
    const res = await post({ ...valid, website: "https://spam.example" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(h.save).not.toHaveBeenCalled();
  });

  it("reports the form unavailable when the database is not configured", async () => {
    h.configured = false;
    const res = await post(valid);
    expect(res.status).toBe(503);
    expect(h.save).not.toHaveBeenCalled();
  });

  it("returns the limiter response when rate limited", async () => {
    h.limited = new Response(JSON.stringify({ error: "Too many requests." }), { status: 429 });
    const res = await post(valid);
    expect(res.status).toBe(429);
    expect(h.save).not.toHaveBeenCalled();
  });

  it("returns 503 when the insert fails", async () => {
    h.save.mockRejectedValueOnce(new Error("db down"));
    const res = await post(valid);
    expect(res.status).toBe(503);
  });
});
