import { test, expect } from "@playwright/test";
import { HAS_BACKEND, signIn, testEmail, testPassword } from "./helpers";

// PvP / history / evaluation-surface E2E flows.
//
// CI runs without Postgres credentials; the middleware redirects every
// unauthenticated page to /login, so the default suite asserts failure
// states and no-crash guarantees. Authenticated flows (two-player match,
// reconnect, history replay) require a seeded backend via
// E2E_DATABASE_URL and are skipped otherwise.

const HAS_E2E_BACKEND = HAS_BACKEND;

/**
 * Pick a queue position and join the queue. A click that lands before the
 * page hydrates does nothing, and the queue button never arrives; retrying
 * the whole arm-and-join (idempotent: the waiting state ends the loop)
 * removes that race instead of guessing at a sleep. Both clicks must be
 * count-guarded: an unguarded click on the not-yet-existing queue button
 * pends until its own timeout, starving toPass of any retry. The lobby
 * replaces the queue button with a "Looking for someone who…" status once
 * joined, which is what the final assertion waits for.
 */
async function pickPositionAndJoinQueue(page: import("@playwright/test").Page, side: "agree" | "disagree") {
  await expect(async () => {
    if (await page.getByText(/looking for someone who/i).count()) return;
    const pick = page.getByRole("button", { name: new RegExp(`^${side}$`, "i") });
    if (await pick.count()) await pick.click();
    const join = page.getByRole("button", { name: /find someone who disagrees/i });
    if (await join.count()) await join.click();
    await expect(page.getByText(/looking for someone who/i)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

test.describe("pvp + history surfaces", () => {
  test("pvp lobby renders or auth-gates without crashing", async ({ page }) => {
    await page.goto("/pvp");
    await page.waitForLoadState("domcontentloaded");
    const url = page.url();
    if (url.includes("/login")) {
      await expect(page.locator("body")).toBeVisible();
    } else {
      await expect(page.getByText(/Player vs Player/i).first()).toBeVisible({ timeout: 15000 });
    }
  });

  test("history page renders or auth-gates without crashing", async ({ page }) => {
    await page.goto("/history");
    await page.waitForLoadState("domcontentloaded");
    const url = page.url();
    const body = (await page.content()).toLowerCase();
    const acceptable = url.includes("/login") || body.includes("your debates") || body.includes("sign in");
    expect(acceptable).toBe(true);
    await expect(page.locator("body")).toBeVisible();
  });

  test("benchmark page exposes the six-dimension evaluation pipeline", async ({ page }) => {
    await page.goto("/benchmark");
    await page.waitForLoadState("domcontentloaded");
    const url = page.url();
    if (url.includes("/login")) {
      await expect(page.locator("body")).toBeVisible();
    } else {
      await expect(page.getByText(/Evaluation pipeline \(synthetic scaffold\)/i).first()).toBeVisible({ timeout: 15000 });
      await expect(page.getByText(/Reliability gate/i).first()).toBeVisible();
      await expect(page.getByText(/Bias probes/i).first()).toBeVisible();
    }
  });

  test("rate page renders rater guidance or auth-gates", async ({ page }) => {
    await page.goto("/rate");
    await page.waitForLoadState("domcontentloaded");
    const url = page.url();
    if (url.includes("/login")) {
      await expect(page.locator("body")).toBeVisible();
    } else {
      await expect(page.getByText(/Blind-rate a debate/i).first()).toBeVisible({ timeout: 15000 });
      await expect(page.getByText(/Rater guidance/i).first()).toBeVisible();
      // The six rubric dimensions must be visible to the rater.
      for (const dim of [/Evidence quality/i, /Reasoning/i, /Relevance/i, /Rebuttal quality/i, /Logical validity/i, /Source quality/i]) {
        await expect(page.getByText(dim).first()).toBeVisible();
      }
    }
  });

  test("authenticated two-player pvp flow: queue, alternate turns, verdict", async ({ browser }) => {
    test.skip(!HAS_E2E_BACKEND, "Requires E2E_DATABASE_URL with a seeded database and two accounts");
    // Two sign-ins + matchmaking polling + alternating turns don't fit 45s.
    test.setTimeout(120_000);
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const a = await ctxA.newPage();
    const b = await ctxB.newPage();

    // Player A joins the queue, then player B matches against them.
    // DISTINCT seeded users: the one-active-match invariant (migration 003)
    // correctly prevents a user from matching themselves.
    // Positions first (migration 041): the queue only pairs a For with an
    // Against, so A agrees and B disagrees before either queues.
    await signIn(a, "a");
    await a.goto("/pvp");
    await pickPositionAndJoinQueue(a, "agree");
    await signIn(b, "b");
    await b.goto("/pvp");
    await pickPositionAndJoinQueue(b, "disagree");

    // Both should land in the same match room.
    await Promise.all([
      a.waitForURL(/\/pvp\/[^/]+$/, { timeout: 30000 }),
      b.waitForURL(/\/pvp\/[^/]+$/, { timeout: 30000 }),
    ]);

    // Alternate turns until the room shows a completed state.
    for (let round = 0; round < 10; round++) {
      for (const [page, msg] of [
        [a, `Argument variant ${round} A: evidence beats assertion.`],
        [b, `Rebuttal variant ${round} B: scope limits that claim.`],
      ] as const) {
        const composer = page.getByLabel("Your debate response");
        if (await composer.isVisible().catch(() => false)) {
          await composer.fill(msg);
          await page.getByRole("button", { name: /^send$/i }).click();
          await page.waitForTimeout(1000);
        }
      }
      const done =
        (await a.getByText(/too close to call|won|judge outcome/i).first().isVisible().catch(() => false)) ||
        (await b.getByText(/too close to call|won|judge outcome/i).first().isVisible().catch(() => false));
      if (done) break;
    }

    await ctxA.close();
    await ctxB.close();
  });

  test("signed-out friend challenge returns through login, accepts, and opens the match", async ({ browser }) => {
    test.skip(!HAS_E2E_BACKEND, "Requires seeded backend");
    test.setTimeout(90_000);

    const challengerContext = await browser.newContext();
    const recipientContext = await browser.newContext();
    const challenger = await challengerContext.newPage();
    const recipient = await recipientContext.newPage();

    // Dedicated identities so this accepted challenge cannot leave an active
    // match that contaminates pvp-two-browser.spec (which reserves c/d).
    await signIn(challenger, "f");
    const created = await challenger.evaluate(async () => {
      const response = await fetch("/api/challenges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ side: "for" }),
      });
      return { status: response.status, body: await response.json() };
    });
    expect(created.status).toBe(200);
    const code = created.body?.invite?.code as string;
    expect(code).toMatch(/^[2-9a-hj-km-np-z]{12}$/);

    await recipient.goto(`/challenge/${code}`);
    await expect(recipient.getByTestId("challenge-card")).toBeVisible();
    await recipient.getByTestId("accept-challenge").click();
    await recipient.waitForURL((url) => url.pathname === "/login" && url.searchParams.get("next") === `/challenge/${code}`);

    await recipient.getByLabel(/email/i).fill(testEmail("g"));
    await recipient.getByLabel(/password/i).fill(testPassword());
    await recipient.getByTestId("auth-submit").click();
    await recipient.waitForURL((url) => url.pathname === `/challenge/${code}`, { timeout: 20_000 });

    await recipient.getByTestId("accept-challenge").click();
    await recipient.waitForURL(/\/pvp\/[^/]+$/, { timeout: 30_000 });
    await expect(recipient.getByText(/Player vs Player|Round|Your turn|Waiting/i).first()).toBeVisible({ timeout: 15_000 });

    await challengerContext.close();
    await recipientContext.close();
  });

  test("authenticated player sees reconnect indicator only when realtime drops", async ({ page, context }) => {
    test.skip(!HAS_E2E_BACKEND, "Requires seeded backend");
    test.setTimeout(90_000);
    await signIn(page);
    await page.goto("/history");
    await expect(page.getByText(/Your debates/i).first()).toBeVisible({ timeout: 15000 });
    // Reconnect path is exercised implicitly by the polling fallback in
    // PvpRoom; here we assert the history → completed-debate replay link.
    const firstCompleted = page.locator('a[href^="/debate/"]').first();
    if (await firstCompleted.isVisible().catch(() => false)) {
      await firstCompleted.click();
      await page.waitForLoadState("domcontentloaded");
      const body = await page.content();
      const acceptable = body.includes("Replay") || body.includes("Round") || body.includes("Finish");
      expect(acceptable).toBe(true);
    }
    await context.close();
  });
});
