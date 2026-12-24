import { describe, expect, it } from "vitest";
import { HOME_DESCRIPTION, HOME_KEYWORDS, HOME_TITLE } from "./homeMetadata";
import { SPRINT_ESTIMATE_MINUTES } from "./sprint";

describe("home metadata", () => {
  it("names what the product is in the default title", () => {
    expect(HOME_TITLE).toContain("Daily Debate");
    expect(HOME_TITLE).toContain(`${SPRINT_ESTIMATE_MINUTES}-minute`);
    expect(HOME_TITLE).toContain("debate practice");
  });

  it("says what a visitor does, how long it takes and that trying needs no account", () => {
    expect(HOME_DESCRIPTION).toContain("Argue a motion against an AI opponent");
    expect(HOME_DESCRIPTION).toContain("one weakness to fix");
    expect(HOME_DESCRIPTION).toContain(`${SPRINT_ESTIMATE_MINUTES} minutes a day`);
    expect(HOME_DESCRIPTION).toContain("no account needed to try");
    expect(HOME_DESCRIPTION.length).toBeLessThanOrEqual(160);
  });

  it("keeps the keywords on what the product is today", () => {
    expect(HOME_KEYWORDS).toContain("debate practice");
    expect(HOME_KEYWORDS).not.toContain("PvP");
  });
});
