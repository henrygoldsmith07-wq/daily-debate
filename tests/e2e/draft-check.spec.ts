import { test, expect } from "@playwright/test";
import { HAS_BACKEND, signIn } from "./helpers";

/**
 * The pre-submit draft check is available in the real solo room: the learner
 * can open it before sending, see the parts checklist for the current draft,
 * and Send stays theirs to press. Needs the disposable e2e database with
 * E2E_MOCK_AI=1; no real provider calls.
 */
test.describe("draft check (real browser)", () => {
  test.skip(!HAS_BACKEND || !process.env.E2E_MOCK_AI, "needs the disposable e2e database and deterministic AI");

  test("a Sprint learner can check a draft before sending, and sending is not blocked", async ({ page }) => {
    // e2e-e: this spec leaves today's Sprint debate open (that is the state
    // it inspects), so it may not share a user with specs that expect a
    // clean Today board (published-assessment-rules, solo-full-flow).
    // A dedicated user: this spec deliberately leaves an active solo debate
  // behind, so it must not share an account with a spec that needs a clean
  // home screen (sprint-repair-loop signs in as "e" expecting start-sprint).
  await signIn(page, "h");
    await page.getByTestId("start-sprint").click();
    await page.waitForURL(/\/debate\//, { timeout: 20_000 });

    const composer = page.getByLabel("Your debate response");
    await expect(composer).toBeVisible({ timeout: 20_000 });

    const panel = page.getByTestId("draft-check");
    await expect(panel).toBeVisible();
    await panel.locator("summary").click();

    // The honesty framing travels with the checklist.
    await expect(panel.getByText("not a score", { exact: false })).toBeVisible();
    // The claim row is never suppressed (it cues no measured retest skill).
    await expect(panel.locator('[data-draft-item="claim"]')).toBeVisible();

    // A thin draft is flagged as too short to read, with the position hint.
    await composer.fill("Phones are bad.");
    await expect(page.getByTestId("draft-check-too-short")).toBeVisible();

    // A fuller draft updates the same checklist live, and Send stays available.
    await composer.fill(
      "This house would ban phones in school because lesson use fragments attention, which means less learning happens for the whole class.",
    );
    await expect(panel.locator('[data-draft-item="claim"][data-observed="yes"]')).toBeVisible();
    await expect(panel.locator('[data-draft-item="reasoning"][data-observed="yes"]')).toBeVisible();
    await expect(page.getByRole("button", { name: /^send$/i })).toBeEnabled();
  });
});
