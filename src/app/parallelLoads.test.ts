import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function source(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

// Latency guard: the independent reads on these pages run in one round-trip.
// A refactor that turns them back into sequential awaits adds a database
// round-trip to every page view.
describe("independent page reads run in one round-trip", () => {
  it("history loads its four panels together", () => {
    const s = source("src/app/history/page.tsx");
    expect(s).toContain("const [loopChain, reminderPrefs, loopStreak, calendar] = await Promise.all([");
  });

  it("leaderboard loads the table, ratings and own summary together", () => {
    const s = source("src/app/leaderboard/page.tsx");
    expect(s).toContain("const [{ data: profiles }, ratings, mine] = await Promise.all([");
  });

  it("debate page loads topic and turns together", () => {
    const s = source("src/app/debate/[debateId]/page.tsx");
    expect(s).toContain("const [{ data: topic }, { data: turns }] = await Promise.all([");
  });

  it("pvp match page loads topic, turns and both names together", () => {
    const s = source("src/app/pvp/[matchId]/page.tsx");
    expect(s).toContain(
      "const [{ data: topic }, { data: turns }, { data: playerAProfile }, { data: playerBProfile }] = await Promise.all([",
    );
  });

  it("dna page loads the model and coaching context together", () => {
    const s = source("src/app/dna/page.tsx");
    expect(s).toContain("const [model, context] = await Promise.all([");
  });
});
