import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function source(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

// Latency guard: the reads before the opponent is called run in one round-trip.
// A refactor that turns them back into sequential awaits adds a database
// round-trip to every turn — the loop's slowest moment.
describe("turn routes run their pre-AI reads in one round-trip", () => {
  it("solo turn: IP ceiling and session together, then per-user ceiling and debate together", () => {
    const s = source("src/app/api/solo/[debateId]/turn/route.ts");
    expect(s).toContain("const [ipLimited, { data: { user } }] = await Promise.all([");
    expect(s).toContain("const [userLimit, { data: debate, error: debateError }] = await Promise.all([");
    expect(s).toContain("const [{ data: topic, error: topicError }, { data: turns, error: turnsError }] = await Promise.all([");
  });

  it("guest turn: both ceilings and today's topic together", () => {
    const s = source("src/app/api/guest/turn/route.ts");
    expect(s).toContain("const [perIp, global, topic] = await Promise.all([");
  });

  it("progress: weekly loop and loop chain together", () => {
    const s = source("src/app/progress/page.tsx");
    expect(s).toContain("const [weeklyLoop, loopChain] = await Promise.all([");
  });
});
