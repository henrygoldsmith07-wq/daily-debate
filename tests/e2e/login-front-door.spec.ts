import { test, expect, type Locator } from "@playwright/test";

// Login is the front door: the labelled margin repair must show what the
// product does, the form (or the guest fallback when accounts are down) must
// stay the primary action, and neither may cause sideways scroll on a phone.
// The harness may start without a database, so the form is asserted when it is
// present and the fallback is asserted otherwise.

async function primaryAction(page: import("@playwright/test").Page): Promise<Locator> {
  const submit = page.getByTestId("auth-submit");
  if (await submit.count()) return submit;
  return page.getByRole("link", { name: /try a guest debate/i });
}

test.describe("login front door", () => {
  test("shows the labelled repair proof without sideways scroll on desktop", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login");

    const proof = page.getByTestId("login-sample-repair");
    await expect(proof).toBeVisible();
    await expect(proof).toContainText("One repair, in the margin");
    await expect(proof).toContainText("Sample · not your work");
    await expect(proof.locator("mark")).toContainText("because a 32-hour schedule held output steady");

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
  });

  for (const [name, height] of [["phone", 844], ["short phone", 667]] as const) {
    test(`keeps the repair and the primary action in the first ${name} viewport`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height });
      await page.goto("/login");

      const proof = page.getByTestId("login-sample-repair");
      const action = await primaryAction(page);
      await expect(proof).toBeVisible();
      await expect(action).toBeVisible();

      const proofBox = await proof.boundingBox();
      const actionBox = await action.boundingBox();
      expect(proofBox).not.toBeNull();
      expect(actionBox).not.toBeNull();
      expect(proofBox!.y).toBeLessThan(actionBox!.y);
      expect(actionBox!.y + actionBox!.height).toBeLessThanOrEqual(height);

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      expect(overflow).toBe(true);
    });
  }

  test("walks the form with a visible focus outline", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/login");
    if (!(await page.getByTestId("login-auth-form").count())) return;

    const firstTab = page.getByRole("tab", { name: "Sign in" });
    await firstTab.focus();
    const outline = await firstTab.evaluate((el) => {
      const s = getComputedStyle(el);
      return { style: s.outlineStyle, width: s.outlineWidth };
    });
    expect(outline.style).toBe("solid");
    expect(parseFloat(outline.width)).toBeGreaterThanOrEqual(2);
  });

  // The other two threshold screens share the shell and must not fall back to
  // a generic card when someone arrives from a reset email.
  test("keeps the proof and the primary action on forgot-password", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/login/forgot-password");

    const proof = page.getByTestId("login-sample-repair");
    const submit = page.getByRole("button", { name: /send reset link/i });
    await expect(proof).toBeVisible();
    await expect(submit).toBeVisible();

    const box = await submit.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(844);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(overflow).toBe(true);
  });

  test("gives a tokenless reset link a real next step instead of a dead form", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/login/reset-password");

    await expect(page.getByTestId("login-sample-repair")).toBeVisible();
    // Next's route announcer also carries role=alert; scope to the form's own
    // message so this checks the app state, not a framework helper.
    await expect(page.locator("form [role='alert']")).toContainText("missing its reset token");
    const retry = page.getByRole("link", { name: /request a new reset link/i });
    await expect(retry).toBeVisible();
    await expect(page.getByRole("button", { name: /update password/i })).toBeDisabled();
  });
});
