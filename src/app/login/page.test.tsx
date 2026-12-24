import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// The login front door is an async server component. Render it directly with
// the database check and server actions stubbed, the way the guest tests render
// statically: no browser, no account, no data writes.
const flags = vi.hoisted(() => ({ configured: true }));

vi.mock("@/lib/backend/env", () => ({ isDatabaseConfigured: () => flags.configured }));
vi.mock("./actions", () => ({
  signIn: async () => ({ error: null }),
  signUp: async () => ({ error: null }),
}));

import LoginPage from "./page";

async function render(mode?: string): Promise<string> {
  const element = await LoginPage({ searchParams: Promise.resolve(mode ? { mode } : {}) });
  return renderToStaticMarkup(element);
}

async function renderParams(params: Record<string, string>): Promise<string> {
  return renderToStaticMarkup(await LoginPage({ searchParams: Promise.resolve(params) }));
}

afterEach(() => {
  flags.configured = true;
});

describe("login front door", () => {
  it("shows the labelled margin repair beside a working sign-in form", async () => {
    const html = await render();

    expect(html).toContain("login-door");
    expect(html).toContain("One repair, in the margin");
    expect(html).toContain("Sample · not your work");
    expect(html).toContain("A four-day work week should become the standard full-time schedule");
    expect(html).toContain("<mark>because a 32-hour schedule held output steady while sick days fell in the Iceland trials</mark>");

    expect(html).toContain("login-auth-form");
    expect(html).toContain('name="email"');
    expect(html).toContain('name="password"');
    expect(html).toContain("data-testid=\"auth-submit\"");
    expect(html).toContain("Sign in</button>");
    expect(html).toContain("Privacy");
    expect(html).toContain("Terms");
  });

  it("opens on Create account when the sign-up mode is requested", async () => {
    const html = await render("signup");
    expect(html).toContain("Create account</button>");
    expect(html).toContain('name="displayName"');
  });

  it("makes the Create account tab a sign-up screen, not a sign-in screen", async () => {
    const html = await render("signup");
    // What a new account keeps, the 8-character minimum the input enforces,
    // and no "Forgot password?" link for an account that does not exist yet.
    expect(html).toContain("Free. Your progress, skill scores and history carry over from one day to the next.");
    expect(html).toContain("At least 8 characters.");
    expect(html).toContain('aria-describedby="password-hint"');
    expect(html).not.toContain("Forgot password?");
    expect(html).toContain("Sign in or create a free account to keep your own repairs.");
  });

  it("keeps Forgot password? on the sign-in tab and offers a guest path", async () => {
    const html = await render();
    expect(html).toContain("Forgot password?");
    expect(html).not.toContain("At least 8 characters.");
    expect(html).toContain("Try a guest debate first — no account needed");
    expect(html).toContain('href="/"');
  });

  it("keeps the repair proof in the guest fallback when accounts are down", async () => {
    flags.configured = false;
    const html = await render();
    expect(html).toContain("Sign-in is temporarily unavailable");
    expect(html).toContain("One repair, in the margin");
    expect(html).not.toContain("login-auth-form");
  });

  it("tells a visitor redirected from a protected page that they will go straight there", async () => {
    const html = await renderParams({ reason: "sign-in-required", next: "/history" });
    expect(html).toContain("open that page");
    expect(html).toContain("go straight there afterwards");
    expect(html).not.toContain("That is the whole job.");
  });

  it("keeps the default caption when there is no protected page to return to", async () => {
    const html = await renderParams({ reason: "sign-in-required", next: "/" });
    expect(html).toContain("That is the whole job.");
  });
});
