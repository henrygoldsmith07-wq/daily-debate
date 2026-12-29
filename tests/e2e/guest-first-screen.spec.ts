import { test, expect } from "@playwright/test";
import { skipGuestOnboarding } from "./helpers";

// First screen on a phone (29 Dec 2026 UI pass): a fresh visitor lands on the
// two-question onboarding with its primary action in the first viewport, then
// reaches the practice card through the routed payoff preview. Returning
// visitors (onboarding already done) still get Start in the first viewport on
// tall and short phones, with a long motion title.

test.describe("guest first screen at phone width", () => {
  test("opens onboarding in the first viewport and walks to Start", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // A fresh browser context has no saved practice, so the first load is the
    // first-run state. (Clearing storage right after load races the arena's
    // own first save and would skip the gate on the reload.)
    await page.goto("/");

    const onboarding = page.getByTestId("guest-onboarding");
    await expect(onboarding).toBeVisible();
    await expect(onboarding.getByRole("heading", { level: 1 })).toContainText(/make your case/i);

    const getStarted = onboarding.getByRole("button", { name: /get started/i });
    await expect(getStarted).toBeVisible();
    const firstBox = await getStarted.boundingBox();
    expect(firstBox).not.toBeNull();
    expect(firstBox!.y + firstBox!.height).toBeLessThanOrEqual(844);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await getStarted.click();
    await page.getByRole("button", { name: /think on my feet/i }).click();
    await page.getByRole("button", { name: /^continue/i }).click();
    await page.getByRole("button", { name: /claim without evidence/i }).click();
    await page.getByRole("button", { name: /show me how/i }).click();
    await expect(onboarding).toContainText("line of evidence");
    await page.getByRole("button", { name: /try it on today/i }).click();

    const preview = page.getByTestId("guest-repair-preview");
    await expect(preview).toBeVisible();
    await expect(preview).toContainText("because more time to sleep could help students arrive ready to concentrate");

    const start = page.getByRole("button", { name: /start a free practice/i });
    await expect(start).toBeVisible();
    const previewBox = await preview.boundingBox();
    const startBox = await start.boundingBox();
    expect(previewBox).not.toBeNull();
    expect(startBox).not.toBeNull();
    // On a phone the card (with Start) comes before the example visually...
    expect(startBox!.y).toBeLessThan(previewBox!.y);
    // ... and the whole Start button fits the first phone screen.
    expect(startBox!.y + startBox!.height).toBeLessThanOrEqual(844);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  // Short phones are the common case, not the edge: at 390x667 (iPhone SE
  // class) Start must stay inside the first viewport.
  test("keeps Start in the first viewport on a short phone", async ({ page }) => {
    await skipGuestOnboarding(page);
    await page.setViewportSize({ width: 390, height: 667 });
    await page.goto("/");

    const start = page.getByRole("button", { name: /start a free practice/i });
    await expect(start).toBeVisible();
    const box = await start.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(667);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  // Worst-case content: a long three-line motion title must not push Start
  // below the fold on a tall phone.
  test("keeps Start in view with a long motion title", async ({ page }) => {
    await skipGuestOnboarding(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    await page.evaluate(() => {
      const title = document.querySelector(".home-motion-title");
      if (title) title.textContent = "Should the government make voting mandatory for every adult citizen in national elections?";
    });

    const start = page.getByRole("button", { name: /start a free practice/i });
    await expect(start).toBeVisible();
    const box = await start.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(844);
  });
});
