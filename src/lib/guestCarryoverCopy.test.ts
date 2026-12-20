import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { guestCarryoverRepairCopy } from "./guestCarryoverCopy";

describe("guestCarryoverRepairCopy", () => {
  it("does not turn a retest that was not taken into a negative result", () => {
    const notRun = guestCarryoverRepairCopy({ repaired: true, observed: false, retestNotRun: true });
    expect(notRun).toBe("You repaired it in the rewrite.");
    expect(notRun).not.toContain("did not reappear");

    expect(guestCarryoverRepairCopy({ repaired: true, observed: false, retestNotRun: false })).toBe(
      "You repaired it in the rewrite, though it did not reappear in the guest retest.",
    );
  });

  it("keeps observed and unrepaired outcomes distinct", () => {
    expect(guestCarryoverRepairCopy({ repaired: true, observed: true, retestNotRun: false })).toBe(
      "You repaired it, and it showed up again in the guest retest.",
    );
    expect(guestCarryoverRepairCopy({ repaired: false, observed: false, retestNotRun: false })).toBe(
      "You have not fully repaired it yet.",
    );
  });

  it("puts not-run ahead of a stale observed flag", () => {
    expect(guestCarryoverRepairCopy({ repaired: true, observed: true, retestNotRun: true })).toBe(
      "You repaired it in the rewrite.",
    );
  });

  it("wires Today through the explicit state copy", () => {
    const page = readFileSync(path.join(process.cwd(), "src/app/page.tsx"), "utf8");
    expect(page).toContain("guestCarryoverRepairCopy(guestCarryover)");
    expect(page).not.toMatch(/guestCarryover\.repaired\s*\?\s*guestCarryover\.observed/);
  });
});
