import { describe, expect, it } from "vitest";
import { findHoldback, GUEST_HOLDBACKS, parseGuestHoldback } from "./guestIntake";

describe("guestIntake", () => {
  it("gives every holdback answer a real feature and a payoff sentence", () => {
    expect(GUEST_HOLDBACKS).toHaveLength(4);
    for (const option of GUEST_HOLDBACKS) {
      expect(option.label.length).toBeGreaterThan(0);
      expect(option.feature.length).toBeGreaterThan(0);
      expect(option.payoff.endsWith(".")).toBe(true);
    }
  });

  it("parses only known holdback ids from storage", () => {
    expect(parseGuestHoldback("freeze")).toBe("freeze");
    expect(parseGuestHoldback("  improve-fast ")).toBe("improve-fast");
    expect(parseGuestHoldback("not-a-holdback")).toBeNull();
    expect(parseGuestHoldback("")).toBeNull();
    expect(parseGuestHoldback(null)).toBeNull();
  });

  it("routes same-mistakes to the weakness feedback feature", () => {
    expect(findHoldback("same-mistakes").feature).toMatch(/weakness/i);
  });
});
