import { describe, expect, it } from "vitest";
import { ladderCopy, ladderState } from "./retestLadder";

describe("retestLadder", () => {
  it("claims nothing below the observed sample gate", () => {
    const s = ladderState(["passed"]);
    expect(s.status).toBe("insufficient_evidence");
    expect(s.level).toBe("standard");
    expect(ladderCopy(s)).toMatch(/Not enough/);
  });
  it("steps up after two consecutive passes and offers it", () => {
    const s = ladderState(["passed", "passed"]);
    expect(s.level).toBe("tougher");
    expect(s.offerLevel).toBe("tougher");
    expect(s.status).toBe("offer");
    expect(ladderCopy(s)).toContain("tougher");
  });
  it("a failure steps back and resets the streak", () => {
    const s = ladderState(["passed", "passed", "failed"]);
    expect(s.level).toBe("standard");
    expect(s.status).toBe("stepped-back");
  });
  it("ignores inconclusive outcomes", () => {
    expect(ladderState(["passed", "inconclusive", "passed"]).level).toBe("tougher");
  });
  it("does not offer another level on the exact pass that reaches the top", () => {
    const s = ladderState(["passed", "passed", "passed", "passed"]);
    expect(s.level).toBe("hardest");
    expect(s.offerLevel).toBeNull();
    expect(s.status).toBe("steady");
    expect(ladderCopy(s)).toBeNull();
  });
  it("caps at the top level with no further offer", () => {
    const s = ladderState(["passed", "passed", "passed", "passed", "passed", "passed"]);
    expect(s.level).toBe("hardest");
    expect(s.offerLevel).toBeNull();
  });
});

import { ladderLevelForRetest, ladderToDifficulty } from "./retestLadder";
describe("ladder at retest start", () => {
  it("stays standard without evidence", () => {
    expect(ladderLevelForRetest(["passed"])).toBe("standard");
  });
  it("earns tougher after two passes, maps to difficulty", () => {
    expect(ladderLevelForRetest(["passed", "passed"])).toBe("tougher");
    expect(ladderToDifficulty("tougher")).toBe("challenging");
    expect(ladderToDifficulty("hardest")).toBe("expert");
  });
  it("steps back after a failure", () => {
    expect(ladderLevelForRetest(["passed", "passed", "failed"])).toBe("standard");
  });
});
