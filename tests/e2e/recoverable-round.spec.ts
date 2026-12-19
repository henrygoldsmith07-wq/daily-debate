import { test, expect, type Page } from "@playwright/test";
import { HAS_BACKEND, signIn } from "./helpers";

/**
 * An interrupted solo round must recover in the REAL browser.
 *
 * The first turn request is allowed to reach the server, then its response is
 * cut before the client sees the persisted result. That is the documented
 * failure the room is built for: the server keeps generating and committing,
 * while the learner reloads and carries on from durable state. The spec also
 * checks the pending/retryable states while the round is in flight, the closed
 * state after finishing, and that a reopened result still names the original
 * motion with speaker-and-round attribution after the UTC day rolls over.
 *
 * Requires the same disposable backend as the other authenticated specs:
 * E2E_DATABASE_URL plus E2E_MOCK_AI=1 on the server. No real provider calls.
 */
const BEFORE_MIDNIGHT = new Date("2026-11-30T23:50:00.000Z");
const AFTER_MIDNIGHT = new Date("2026-12-01T00:05:00.000Z");
const CONTRIBUTIONS = [
  "According to NREL data, commuters cannot absorb another fare rise, so the council should cap the price at two pounds.",
  "The subsidy would crowd out school funding and road repairs next year, which the council must weigh.",
  "That cost is smaller than the overtime already paid for traffic delays, so the cap still wins on balance.",
];

// Count committed learner turns only: the transcript marks them with the
// sr-only "You: " speaker label, which the transient pending echo (a duplicate
// bubble shown while the turn is in flight) does not carry. Exact bare-text
// matching broke when that label moved inside the same quote element.
async function transcriptCount(page: Page, text: string): Promise<number> {
  return page.getByRole("log").getByText(`You: ${text}`).count();
}

test.describe("recoverable solo round (real browser)", () => {
  test.skip(!HAS_BACKEND || !process.env.E2E_MOCK_AI, "needs the disposable e2e database and deterministic AI");

  test("a dropped first response is replayed once, and the closed result survives midnight", async ({ page }) => {
    await page.clock.setFixedTime(BEFORE_MIDNIGHT);
    await signIn(page, "m");

    await expect(page.getByTestId("start-sprint")).toBeVisible({ timeout: 20_000 });
    const motion = (await page.locator("body").innerText()).match(/Today's motion/i);
    expect(motion).toBeTruthy();
    await page.getByTestId("start-sprint").click();
    await page.waitForURL(/\/debate\//, { timeout: 20_000 });
    const debateUrl = page.url();
    const motionTitle = await page.locator("h1").first().innerText();
    expect(motionTitle).toBeTruthy();

    let cut = false;
    await page.route("**/api/solo/*/turn", async (route) => {
      const accept = route.request().headers()["accept"] ?? "";
      if (!cut && accept.includes("text/event-stream")) {
        cut = true;
        // Let the server record and commit the turn, then drop the response:
        // exactly the lost-response case the client must survive.
        await route.fetch();
        await route.fulfill({
          status: 503,
          json: {
            error: "Connection lost. Your response is saved — reload to continue.",
            submissionSaved: true,
            stagedMessage: CONTRIBUTIONS[0],
          },
        });
        return;
      }
      await route.continue();
    });

    const composer = page.getByLabel("Your debate response");
    await expect(composer).toBeVisible({ timeout: 30_000 });
    await composer.fill(CONTRIBUTIONS[0]);
    await page.getByRole("button", { name: /^send$/i }).click();

    // The room exposes the retryable state: one error surface says the answer
    // was saved, and the composer keeps that exact draft for another send.
    await expect(page.getByText(/connection lost/i)).toBeVisible({ timeout: 15_000 });
    await expect(composer).toHaveValue(CONTRIBUTIONS[0]);
    await expect(page.getByText(/your response is saved\. send it again to resume/i)).toBeVisible();
    expect(cut).toBe(true);

    // The server has had time to finish generation after the cut connection.
    await page.waitForTimeout(2_000);
    await page.reload();
    await expect(composer).toBeVisible({ timeout: 30_000 });

    // Retry through the UI from durable state: the dropped contribution is in
    // the transcript exactly once, and the round can be continued normally.
    await expect(page.getByRole("log")).toContainText(CONTRIBUTIONS[0]);
    expect(await transcriptCount(page, CONTRIBUTIONS[0])).toBe(1);
    await composer.fill(CONTRIBUTIONS[1]);
    await page.getByRole("button", { name: /^send$/i }).click();
    await expect(page.getByTestId("round-status")).toContainText("Round 3", { timeout: 20_000 });
    expect(await transcriptCount(page, CONTRIBUTIONS[0])).toBe(1);

    await composer.fill(CONTRIBUTIONS[2]);
    await page.getByRole("button", { name: /^send$/i }).click();
    await expect(page.getByTestId("finish-debate")).toBeVisible({ timeout: 20_000 });
    // Closed round: with the sprint cap reached, there is no composer to send
    // another contribution — the room says the round is finished instead.
    await expect(composer).toHaveCount(0);
    await expect(page.getByText(/round limit reached/i)).toBeVisible();

    await page.getByTestId("finish-debate").click();
    await expect(page.getByTestId("result-card")).toBeVisible({ timeout: 30_000 });

    // Crossing 00:00 UTC cannot rewrite a finished round. The reopened result
    // still shows the original motion, and the generated summary keeps the
    // speaker-and-round credits from the supplied transcript rows.
    await page.clock.setFixedTime(AFTER_MIDNIGHT);
    await page.goto(debateUrl);
    await expect(page.getByTestId("result-card")).toBeVisible({ timeout: 20_000 });
    // A replay names the motion it belongs to, even after the UTC day rolled
    // over and Today now offers a different one.
    await expect(page.getByTestId("replay-motion")).toContainText(motionTitle);
    await page.getByTestId("toggle-full-analysis").click();
    const analysis = page.getByTestId("full-analysis");
    await expect(analysis).toContainText(motionTitle);
    await expect(analysis).toContainText("User (round 1)");
    await expect(analysis).toContainText("AI (opposing) (round 1)");
    await expect(analysis).toContainText(CONTRIBUTIONS[0]);
    // The cited source from the learner's own contribution is listed in the
    // reopened result (the Kialo-style reference list).
    await expect(analysis.getByTestId("debate-sources")).toContainText("NREL");
    await expect(page.getByLabel("Your debate response")).toHaveCount(0);
  });
});
