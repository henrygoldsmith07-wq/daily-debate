import { expect, test } from "@playwright/test";
import { skipGuestOnboarding } from "./helpers";

test("keeps the accepted guest rewrite visible after checking and returning from the retest", async ({ page }) => {
  await skipGuestOnboarding(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    sessionStorage.setItem("daily-debate-guest-arena", JSON.stringify({
      version: 1,
      motionDate: new Date().toISOString().slice(0, 10),
      stage: "result",
      side: "for",
      responses: ["one", "two", "three"],
      repair: null,
      retestDemonstrated: null,
      mode: "guided",
    }));
  });
  await page.goto("/");
  const rewrite = "Cities should scrap parking minimums because they push up the cost of new homes.";
  await page.getByLabel("Your improved version").fill(rewrite);
  await page.getByRole("button", { name: "Check my repair" }).click();
  await expect(page.getByTestId("guest-accepted-repair")).toContainText(rewrite);
  await page.getByRole("button", { name: /retest this skill/i }).click();
  await page.getByRole("button", { name: "Back to my result" }).click();
  await expect(page.getByTestId("guest-accepted-repair")).toContainText(rewrite);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
