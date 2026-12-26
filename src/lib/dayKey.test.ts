import { describe, expect, it } from "vitest";
import { dayKeyToNumber, dayKeyToTime, dayNumberToKey, isRealDayKey } from "./dayKey";

describe("day keys", () => {
  it("accepts real calendar days and rejects malformed or impossible ones", () => {
    expect(isRealDayKey("2026-10-16")).toBe(true);
    expect(isRealDayKey("2024-02-29")).toBe(true); // leap day
    expect(isRealDayKey("2026-02-29")).toBe(false); // not a leap year
    expect(isRealDayKey("2026-02-30")).toBe(false); // Date.parse would roll to Mar 2
    expect(isRealDayKey("2026-13-01")).toBe(false);
    expect(isRealDayKey("2026-00-10")).toBe(false);
    expect(isRealDayKey("2026-01-00")).toBe(false);
    expect(isRealDayKey("2026-1-01")).toBe(false);
    expect(isRealDayKey("2026-10-16T00:00:00Z")).toBe(false);
    expect(isRealDayKey("yesterday")).toBe(false);
    expect(isRealDayKey(null)).toBe(false);
    expect(isRealDayKey(20261016)).toBe(false);
  });

  it("converts real day keys to UTC time and whole day numbers, and back", () => {
    expect(dayKeyToTime("2026-10-16")).toBe(Date.UTC(2026, 9, 16));
    expect(dayKeyToTime("2026-02-30")).toBeNull();
    expect(dayKeyToNumber("1970-01-01")).toBe(0);
    expect(dayKeyToNumber("1970-01-02")).toBe(1);
    expect(dayKeyToNumber("2026-02-30")).toBeNull();
    expect(dayNumberToKey(0)).toBe("1970-01-01");
    expect(dayNumberToKey(dayKeyToNumber("2026-10-16")!)).toBe("2026-10-16");
  });
});
