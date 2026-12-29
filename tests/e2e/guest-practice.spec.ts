import { test, expect, type Page } from "@playwright/test";
import { skipGuestOnboarding } from "./helpers";

// The guest motion rotates by UTC day: `guestMotionForDay` indexes
// `GUEST_MOTIONS` by `daysSinceEpoch % length`, and `GuestArena` reads the
// BROWSER clock to pick it.
//
// This spec's writing is deliberately tied to the `phone-free-hour` motion:
// the round-2 concession ("accessibility and family care are real concerns")
// answers that motion's scripted opposing case ("...students who need a phone
// for accessibility, family care, or a safe trip home"), which is what drives
// `addressesOpponent` and the "you engaged the opponent" feedback.
//
// Left unpinned, that made the suite pass only on the one day in seven that
// motion is selected, and fail the other six -- reporting a copy mismatch that
// reads like a product regression rather than a scheduling accident. Pinning
// makes it deterministic; it does not relax any assertion.
//
// 2026-10-08 indexes to 0 (`phone-free-hour`). Re-derive after changing
// GUEST_MOTIONS:
//   Math.floor(Date.parse("2026-10-08T00:00:00Z") / 86_400_000) % 7 === 0
const PINNED_GUEST_DAY = "2026-10-08T12:00:00.000Z";

// These specs exercise the GUIDED case (scripted, local). When the server
// offers the live AI opponent (database + AI configured, as in CI), the guest
// home opens on it, so switch to the guided case first — the same control a
// learner uses. Without the live offer the home is already guided.
async function useGuidedCase(page: Page) {
  const pill = page.getByTestId("guest-mode-pill");
  const toGuided = page.getByRole("button", { name: /use a guided case instead/i });
  if ((await toGuided.count()) === 0) return;
  // Retried: a click that lands before hydration does nothing.
  await expect(async () => {
    if (await toGuided.count()) await toGuided.click();
    await expect(pill).toHaveText(/guided case/i, { timeout: 1_000 });
  }).toPass();
}

test.describe("guest practice honesty", () => {
  test.beforeEach(async ({ page }) => {
    await skipGuestOnboarding(page);
  });

  test("feedback reacts to the writing and the result leads into one repair", async ({ page }) => {
    // This journey checks the clipboard fallback, even when the host browser offers native sharing.
    await page.addInitScript(() => Object.defineProperty(navigator, "share", { value: undefined, configurable: true }));
    await page.clock.setFixedTime(new Date(PINNED_GUEST_DAY));
    await page.goto("/");
    await useGuidedCase(page);

    // Guards the pin itself: if GUEST_MOTIONS is reordered or resized, this
    // fails here with a legible reason instead of surfacing later as an
    // unrelated-looking feedback-copy mismatch.
    await expect(page.locator("#guest-motion")).toContainText(/phone-free hour/i);

    await expect(page.getByText("Guest mode", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /start a free practice/i }).click();

    const response = page.getByLabel("Your response");

    await response.fill(
      "Schools should use a phone-free hour because fewer notifications make it easier for students to focus during lessons.",
    );
    await page.getByRole("button", { name: /send response/i }).click();
    await expect(page.getByTestId("guest-round-feedback")).toContainText("connected your claim to a reason");
    await expect(page.getByTestId("guest-round-feedback")).toContainText("Evidence · not yet");
    await page.getByRole("button", { name: /take the next round/i }).click();

    await response.fill(
      "However, accessibility and family care are real concerns, but schools can allow exceptions because the rule only needs to protect normal lesson time.",
    );
    await page.getByRole("button", { name: /send response/i }).click();
    await expect(page.getByTestId("guest-round-feedback")).toContainText("opposing point");
    await page.getByRole("button", { name: /take the next round/i }).click();

    await response.fill(
      "On balance, focused learning matters more than convenience because students can still access phones outside the protected hour.",
    );
    await page.getByRole("button", { name: /send response/i }).click();
    await page.getByRole("button", { name: /see my result/i }).click();

    await expect(page.getByTestId("guest-result")).toBeVisible();
    await expect(page.getByText("Practice score")).toHaveCount(0);
    await expect(page.getByText(/\/ 100/)).toHaveCount(0);
    // The headline counts kinds of move observed, out of the five listed below it.
    await expect(page.getByTestId("guest-headline")).toContainText(/[0-5]\/5/);
    await expect(page.getByRole("button", { name: /share result/i })).toBeVisible();
    // Wordle-style share: side, one square per round, repair state, link —
    // and none of the learner's words.
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByRole("button", { name: /share result/i }).click();
    await expect(page.getByText("Copied to your clipboard.")).toBeVisible();
    const shared = await page.evaluate(() => navigator.clipboard.readText());
    // Chromium's Windows clipboard returns CRLF on read-back, so accept both.
    expect(shared).toMatch(/^Daily Debate practice · (For|Against)\r?\n[🟩🟨🟥]{3}\r?\nRepair still to do\r?\nhttp.*\/s\?/u);
    expect(shared).not.toMatch(/notifications|phone-free|lessons/i);
    await expect(page.getByTestId("guest-main-weakness")).toContainText("Evidence");

    const repair = page.getByLabel("Your improved version");
    await repair.fill(
      "According to UNESCO research, reducing interruptions can improve learning because students spend more time focused on the lesson.",
    );
    await page.getByRole("button", { name: /check my repair/i }).click();

    await expect(page.getByTestId("guest-repair-feedback")).toContainText("Repair complete");

    // The loop is not finished by the repair alone. Signup is deliberately
    // withheld until the learner has been offered the retest.
    await expect(page.getByTestId("guest-retest-cta")).toBeVisible();
    await page.getByRole("button", { name: /retest this skill/i }).click();

    const retest = page.getByLabel("Your response");
    await retest.fill(
      "A UNESCO study of classroom phone bans reported fewer off-task transitions, which supports the claim during lessons.",
    );
    await page.getByRole("button", { name: /send it/i }).click();

    // One observed instance is reported as exactly that: never as mastery.
    await expect(page.getByTestId("guest-retest-outcome")).toBeVisible();
    await expect(page.getByTestId("guest-retest-outcome")).toContainText("one observed instance");
    await expect(page.getByRole("link", { name: /create a free account/i })).toBeVisible();

    // Finishing closes the loop with confirmation instead of ejecting home.
    await page.getByRole("button", { name: /finish guest practice/i }).click();
    await expect(page.getByTestId("guest-done")).toBeVisible();
    await expect(page.getByRole("link", { name: /create a free account/i })).toBeVisible();
    // Reload survival: the done recap restores in-tab.
    await page.reload();
    await expect(page.getByTestId("guest-done")).toBeVisible();
    await page.getByRole("button", { name: /practice again/i }).click();
    await expect(page.locator("#guest-motion")).toBeVisible();
    // Finishing the rounds marked today on the week row, on this device only.
    await expect(page.getByTestId("week-streak")).toContainText("1 of 7 days this week");

    // Mid-debate reload resumes at the next unanswered round, keeping history.
    await page.getByRole("button", { name: /start a free practice/i }).click();
    await response.fill(
      "Schools should use a phone-free hour because fewer notifications make it easier for students to focus during lessons.",
    );
    await page.getByRole("button", { name: /send response/i }).click();
    await expect(page.getByTestId("guest-round-feedback")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Round 2 of 3")).toBeVisible();
  });

  test("a trigger word alone cannot pass the repair", async ({ page }) => {
    await page.clock.setFixedTime(new Date(PINNED_GUEST_DAY));
    await page.goto("/");
    await useGuidedCase(page);
    await page.getByRole("button", { name: /start a free practice/i }).click();

    const response = page.getByLabel("Your response");
    for (const text of [
      "Schools should use phone-free time because fewer notifications make lessons easier to follow.",
      "Schools should keep the rule because concentration matters for students during ordinary lesson time.",
      "Students should protect learning time because a short phone-free period still leaves the rest of the day available.",
    ]) {
      await response.fill(text);
      await page.getByRole("button", { name: /send response/i }).click();
      const next = page.getByRole("button", { name: /take the next round|see my result/i });
      await next.click();
    }

    const repair = page.getByLabel("Your improved version");
    await repair.fill("According to UNESCO.");
    await page.getByRole("button", { name: /check my repair/i }).click();

    await expect(page.getByTestId("guest-repair-feedback")).toContainText("Not there yet");
  });

  // Guards fix/home-empty-state-teach-skills: before a guest has completed any
  // debates, the guest home must teach the canonical 7 skills (not just invite a
  // sign-up) so first value arrives before there is data to measure. This pins
  // the taxonomy source (skillTaxonomy.SKILL_DIMENSIONS/SKILL_ORDER) to the
  // rendered home: a regression that drops the import, reorders the dimensions,
  // or moves the teaching behind an auth gate fails here.
  test("home teaches the 7 skills before any debate is completed", async ({ page }) => {
    await page.clock.setFixedTime(new Date(PINNED_GUEST_DAY));
    await page.goto("/");

    // Guests land on GuestArena (not the authenticated dashboard), so the teaching
    // lives on the guest home itself. Headings and the framing sentence are matched
    // as substrings because they span sibling text nodes / child spans.
    const skillsDisclosure = page.locator("#guest-skills summary");
    await expect(skillsDisclosure).toBeVisible();
    await skillsDisclosure.click();
    await expect(page.getByText("seven reasoning skills", { exact: false })).toBeVisible();
    await expect(page.getByText("never a metric number", { exact: false })).toBeVisible();

    for (const label of ["Evidence", "Rebuttal", "Logic", "Engagement", "Impact", "Steelmanning", "Structure"]) {
      await expect(page.getByText(label, { exact: true })).toBeVisible();
    }
    // Honesty-safe: the guest home teaches skill *names* with plain-language
    // descriptions, never metric numbers, ratings, or "you are X%" claims.
    const skillsSection = page.locator("#guest-skills");
    await expect(skillsSection).toBeVisible();
    await expect(skillsSection).not.toHaveText(/\d+\s*(debates|points|score|rating|%)/i);
  });

  test("an explicit side is honoured and Challenge me shows its side before starting", async ({ page }) => {
    // 2026-10-08 is an even UTC day count, so Challenge me resolves to For.
    await page.clock.setFixedTime(new Date("2026-10-08T12:00:00Z"));
    await page.goto("/");
    await expect(page.getByTestId("guest-challenge-side")).toContainText(/today.s pick for you: for/i);
    await page.getByRole("button", { name: /^against/i }).click();
    await expect(page.getByTestId("guest-challenge-side")).toHaveCount(0);
    await page.getByRole("button", { name: /start a free practice/i }).click();
    await expect(page.getByText("You argue Against")).toBeVisible();
  });
});
