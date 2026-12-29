import { describe, expect, it } from "vitest";
import { dnaRangeFromSearch, dnaRangeSearch } from "./dnaRange";

describe("DNA range in the URL", () => {
  it("reads a valid range and ignores anything else", () => {
    expect(dnaRangeFromSearch("?range=6")).toBe("6");
    expect(dnaRangeFromSearch("?range=3")).toBe("3");
    expect(dnaRangeFromSearch("?range=all")).toBe("all");
    expect(dnaRangeFromSearch("?range=12")).toBeNull();
    expect(dnaRangeFromSearch("?tab=dna")).toBeNull();
    expect(dnaRangeFromSearch("")).toBeNull();
  });

  it("writes the range and drops it for the default", () => {
    expect(dnaRangeSearch("", "6")).toBe("?range=6");
    expect(dnaRangeSearch("?tab=dna", "3")).toBe("?tab=dna&range=3");
    expect(dnaRangeSearch("?tab=dna&range=6", "all")).toBe("?tab=dna");
    expect(dnaRangeSearch("?range=6", "all")).toBe("");
    expect(dnaRangeSearch("", "all")).toBe("");
  });
});
