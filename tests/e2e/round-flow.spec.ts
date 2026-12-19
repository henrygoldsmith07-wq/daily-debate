import { test, expect } from "@playwright/test";
import { HAS_BACKEND, signIn } from "./helpers";

/**
 * The finished debate's flow sheet is the readable, per-round answer ledger:
 * each opposing argument beside whether it was answered. It is progressive
 * disclosure (Full analysis), present on a fresh result and on its replay.
 * Needs the disposable e2e database with E2E_MOCK_AI=1; no real provider calls.
 */
test.describe("round flow (real browser)", () => {
  test.skip(!HAS_BACKEND || !process.env.E2E_MOCK_AI, "needs the disposable e2e database and deterministic AI");

  test("a Sprint result and its replay show one answered/dropped sheet per round", async ({ page }) => {
    test.setTimeout(150_000);
    await signIn(page, "g");
    await page.getByTestId("start-sprint").click();
    await page.waitForURL(/\/debate\//, { timeout: 20_000 });
    const debateUrl = page.url();

    for (let round = 0; round < 3; round++) {
      const composer = page.getByLabel("Your debate response");
      await expect(composer).toBeVisible({ timeout: 30_000 });
      const answer =
        `Round ${round + 1}: NREL reports that solar costs fell. However, storage investment affects total cost, so the policy must weigh both factors before deciding.`;
      await composer.fill(answer);
      await page.getByRole("button", { name: /^send$/i }).click();
      // Wait on the committed turn, not a fixed sleep: the streamed opponent
      // reply can take longer than a second on a loaded machine. Committed
      // learner turns carry the sr-only "You: " speaker label, so matching it
      // pins the commit itself rather than the transient pending echo, which
      // renders without the label and disappears once the turn lands.
      await expect(page.locator('[role="log"]').getByText(`You: ${answer}`)).toBeVisible({ timeout: 30_000 });
      if (round < 2) {
        // The Send button stays disabled on an empty draft; the composer
        // itself is the signal that the opponent reply has finished.
        await expect(composer).toBeEnabled({ timeout: 30_000 });
      } else {
        await expect(page.getByTestId("round-limit-notice")).toBeVisible({ timeout: 30_000 });
      }
    }

    await page.getByTestId("finish-debate").click();
    await expect(page.getByTestId("result-card")).toBeVisible({ timeout: 30_000 });

    // The sheet stays behind the existing Full analysis disclosure.
    await expect(page.getByTestId("round-flow")).toBeHidden();
    await page.getByTestId("toggle-full-analysis").click();
    const flow = page.getByTestId("round-flow");
    await expect(flow).toBeVisible();
    await expect(flow.getByRole("heading", { name: /speech by speech/i })).toBeVisible();
    await expect(flow.getByTestId("round-flow-note")).toContainText("no later turn");
    await expect(flow.getByTestId("round-flow-table").first()).toBeVisible();
    await expect(flow.locator("thead th").first()).toHaveText("Their argument");
    await expect(flow.locator("thead th").nth(1)).toHaveText("Your answer");

    const rows = flow.getByTestId("round-flow-row");
    expect(await rows.count()).toBeGreaterThan(0);
    for (let i = 0; i < (await rows.count()); i++) {
      const status = await rows.nth(i).getAttribute("data-status");
      expect(["answered", "dropped", "no-chance"]).toContain(status);
    }

    // The displayed total is the count of answered rows, not a separate copy.
    const summary = await flow.getByTestId("round-flow-summary").innerText();
    const answered = Number(/(\d+) answered/.exec(summary)?.[1] ?? -1);
    expect(answered).toBe(await flow.locator('[data-status="answered"]').count());

    // A replay renders the same straightforward sheet, still folded away.
    await page.goto(debateUrl);
    await expect(page.getByTestId("result-card")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("round-flow")).toBeHidden();
    await page.getByTestId("toggle-full-analysis").click();
    await expect(page.getByTestId("round-flow").getByTestId("round-flow-summary")).toHaveText(summary);
  });
});
