import { test, expect } from "@playwright/test";

// First screen on a phone: the Start button is reachable in the first
// viewport at 390x844 without scrolling, and the margin repair example is
// the next thing on the page. Catches the old layout, where the welcome
// block, facts row and side picker pushed Start below the fold. (On wide
// screens the same example sits in the left column before the card; the
// markup order is welcome, example, card at every width.)

test.describe("guest first screen at phone width", () => {
  test("keeps Start in the first viewport, with the repair example present", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    // Fresh contexts have never practised, so the repair example is present.
    await page.evaluate(() => {
      window.localStorage.clear();
      window.sessionStorage.clear();
    });
    await page.reload();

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

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
  });

  // Short phones are the common case, not the edge: at 390x667 (iPhone SE
  // class) Start used to sit ~180px below the fold. The short-viewport
  // compact rules must keep the whole button in the first viewport there.
  test("keeps Start in the first viewport on a short phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 667 });
    await page.goto("/");
    await page.evaluate(() => {
      window.localStorage.clear();
      window.sessionStorage.clear();
    });
    await page.reload();

    const start = page.getByRole("button", { name: /start a free practice/i });
    await expect(start).toBeVisible();
    const box = await start.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(667);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(overflow).toBe(true);
  });

  // Worst-case content: a long three-line motion title must not push Start
  // below the fold on a tall phone either (844px measured 870px before the
  // mid-height tightening).
  test("keeps Start in view with a long motion title", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.evaluate(() => {
      window.localStorage.clear();
      window.sessionStorage.clear();
    });
    await page.reload();

    await page.evaluate(() => {
      const title = document.querySelector(".home-motion-title");
      if (title) title.textContent = "Should the government make voting mandatory for every adult citizen in national elections?";
    });

    const start = page.getByRole("button", { name: /start a free practice/i });
    // Wait for the button like the sibling test above: without this, a slow
    // render (loaded machine, cold server) made boundingBox() return null.
    await expect(start).toBeVisible();
    const box = await start.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(844);
  });
});
