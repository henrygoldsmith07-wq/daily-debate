import { test, expect } from "@playwright/test";
import { HAS_BACKEND, signIn } from "./helpers";

/**
 * The assessment rules are published in the real room before the first answer,
 * with the same reduced-confidence caveat the Sprint result will carry.
 * Needs the disposable e2e database with E2E_MOCK_AI=1; no real provider calls.
 */
test.describe("published assessment rules (real browser)", () => {
  test.skip(!HAS_BACKEND || !process.env.E2E_MOCK_AI, "needs the disposable e2e database and deterministic AI");

  test("a Sprint learner can read what counts before speaking", async ({ page }) => {
    // e2e-f: the spec starts a Sprint and leaves it open, so it needs a user
    // no other spec assumes is clean (draft-check holds e2e-e for the same
    // reason; solo-full-flow's concurrency test relies on e2e-l/e2e-m).
    await signIn(page, "f");
    await page.getByTestId("start-sprint").click();
    await page.waitForURL(/\/debate\//, { timeout: 20_000 });

    const disclosure = page.getByTestId("published-assessment-rules");
    await expect(disclosure).toBeVisible({ timeout: 20_000 });
    await expect(disclosure).toHaveAttribute("data-confidence", "reduced");
    await disclosure.locator("summary").click();

    // One line per canonical dimension, in the canonical order.
    await expect(disclosure.locator("[data-criterion]")).toHaveCount(7);
    await expect(disclosure.getByText("Evidence", { exact: false }).first()).toBeVisible();
    await expect(disclosure.getByText("Engagement", { exact: false }).first()).toBeVisible();
    await expect(disclosure.getByText("not a validated", { exact: false })).toBeVisible();

    // The caveat disclosed before the debate is the one applied after it.
    await expect(page.getByTestId("published-format-caveat")).toContainText("3-round session");

    // The rules are present before the first answer is submitted.
    await expect(page.getByLabel("Your debate response")).toBeVisible();
    await expect(page.getByTestId("pending-user-message")).toHaveCount(0);
  });
});
