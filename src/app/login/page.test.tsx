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

  it("keeps the repair proof in the guest fallback when accounts are down", async () => {
    flags.configured = false;
    const html = await render();
    expect(html).toContain("Sign-in is temporarily unavailable");
    expect(html).toContain("One repair, in the margin");
    expect(html).not.toContain("login-auth-form");
  });
});
