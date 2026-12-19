import { defineConfig, devices } from "@playwright/test";
import webpush from "web-push";

// Throwaway VAPID keys so the push opt-in renders in the production build
// under test (nothing is ever sent: no dispatch runs in e2e).
const vapid = webpush.generateVAPIDKeys();

// E2E for Daily Debate. testDir is scoped to tests/e2e so Playwright never
// picks up the vitest unit tests in src/lib (default testMatch would).
const PORT = Number(process.env.E2E_PORT ?? 4224);
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  // The production build must exist before `next start`, so build here.
  // Without E2E_DATABASE_URL the app starts in guest mode, which is the
  // failure-state surface covered by the credential-free specs.
  webServer: {
    command: `npm run build && npm run start -- --port ${PORT} --hostname 127.0.0.1`,
    env: {
      PORT: String(PORT),
      // CI/local E2E: point the app at the ephemeral Postgres and switch the
      // server-side AI entries to deterministic scripted responses (the
      // browser-layer route mocks in the specs cannot see server-side calls).
      ...(process.env.E2E_DATABASE_URL ? { DATABASE_URL: process.env.E2E_DATABASE_URL } : {}),
      ...(process.env.E2E_MOCK_AI ? { E2E_MOCK_AI: process.env.E2E_MOCK_AI } : {}),
      // Widen (never remove) the auth rate-limit buckets under test: one CI
      // job makes ~20 sign-ins from one IP inside one 15-minute window. See
      // src/app/login/actions.ts (authActionLimited).
      ...(process.env.E2E_AUTH_LIMITS ? { E2E_AUTH_LIMITS: process.env.E2E_AUTH_LIMITS } : {}),
      // Every spec shares one client IP, so the live guest sprint's per-IP
      // daily allowance (two sprints) would otherwise run out mid-suite.
      GUEST_AI_IP_CALLS: process.env.GUEST_AI_IP_CALLS ?? "500",
      // The e2e specs exist to exercise the parked surfaces (PvP, friend
      // challenges, voice), so the production build under test gets the
      // experimental-surfaces flag regardless of the host environment.
      NEXT_PUBLIC_EXPERIMENTAL_SURFACES: "1",
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? vapid.publicKey,
      VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY ?? vapid.privateKey,
      VAPID_SUBJECT: process.env.VAPID_SUBJECT ?? "mailto:e2e@example.com",
    },
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
  projects: [
    {
      name: "chromium",
      // E2E_BROWSER_CHANNEL lets a machine without the pinned Playwright
      // browser build run against system Chrome; CI leaves it unset.
      use: {
        ...devices["Desktop Chrome"],
        // The browser under test must match CI's Linux Chromium, where the
        // Web Speech API does not exist. On a Windows host (headless SAPI
        // voices) the debate room's read-aloud would otherwise add ~15s of
        // real speech per round — and its headless engine can also accept an
        // utterance without ever firing start/end events, which the room's
        // watchdogs recover from but the timing budgets cannot absorb.
        launchOptions: { args: ["--disable-speech-api"] },
        ...(process.env.E2E_BROWSER_CHANNEL ? { channel: process.env.E2E_BROWSER_CHANNEL } : {}),
      },
    },
  ],
});
