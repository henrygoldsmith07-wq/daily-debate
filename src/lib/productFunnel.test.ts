import { describe, expect, it } from "vitest";
import {
  buildFunnelReport,
  buildRepairOutcomeFunnel,
  buildRepairOutcomeRows,
  buildSessionFunnel,
  buildWeeklyCohorts,
  buildWeeklyLoop,
  completenessNote,
  completionTime,
  isSuccessfulRepairCompletion,
  isRepairAttempt,
  repairRetentionComparison,
  returnRate,
  returnRateAfterAnchor,
  summarizeFeedbackMissed,
  takeBounded,
  timeToFirstValue,
  type FunnelEventRow,
} from "./productFunnel";
import type { DebateWeaknessRow, RepairRetestAnalyticsRow, RepairRow } from "./repairEffectiveness";
import type { RepairKind } from "./argumentRepair";

const NOW = "2026-06-15T12:00:00Z";

function row(user: string, name: string, at: string, extra: Partial<FunnelEventRow> = {}): FunnelEventRow {
  return { user_id: user, name, format: null, reason: null, debate_id: null, created_at: at, ...extra };
}

function event(users: string[], name: string, at: string, extra?: Partial<FunnelEventRow>): FunnelEventRow[] {
  return users.map((u) => row(u, name, at, extra));
}

describe("Date-valued timestamps (node-postgres TCP transport)", () => {
  it("treats a Date created_at identically to its ISO string", () => {
    const iso = "2026-06-08T09:00:00Z";
    const asString = [row("u", "daily_viewed", iso)];
    const asDate = [row("u", "daily_viewed", iso, { created_at: new Date(iso) as unknown as string })];
    expect(buildWeeklyCohorts(asDate, NOW, 2)).toEqual(buildWeeklyCohorts(asString, NOW, 2));
    expect(() => buildWeeklyLoop(asDate, NOW, 2)).not.toThrow();
    expect(() => buildFunnelReport(asDate, { now: NOW, minSample: 1 })).not.toThrow();
  });

  // The dayOf() fix covered only three readers. Every other reader that takes
  // FunnelEventRow[] must give the same answer for a Date-valued created_at as
  // for its ISO string, or a plain postgresql:// deployment silently diverges
  // from a Neon HTTP one. Keep the whole surface pinned here.
  it("gives identical results across every funnel reader for Date-valued rows", () => {
    const rows = [
      row("u", "daily_viewed", "2026-06-08T09:00:00Z"),
      row("u", "sprint_started", "2026-06-08T09:05:00Z", { format: "sprint", debate_id: "d1" }),
      row("u", "debate_completed", "2026-06-08T09:20:00Z", { format: "sprint", debate_id: "d1" }),
      row("u", "repair_attempted", "2026-06-09T09:00:00Z", { reason: "depth", debate_id: "d1" }),
      row("u", "repair_completed", "2026-06-09T09:20:00Z", { reason: "depth", debate_id: "d1" }),
    ];
    const asDates = rows.map((r) => ({ ...r, created_at: new Date(r.created_at) as unknown as string }));
    const readers: Array<[string, (rs: FunnelEventRow[]) => unknown]> = [
      ["timeToFirstValue", (rs) => timeToFirstValue(rs, 1)],
      ["completionTime", (rs) => completionTime(rs, 1)],
      ["repairRetentionComparison", (rs) => repairRetentionComparison(rs, NOW, 1)],
      ["buildWeeklyCohorts", (rs) => buildWeeklyCohorts(rs, NOW, 2)],
      ["buildWeeklyLoop", (rs) => buildWeeklyLoop(rs, NOW, 2)],
      ["buildFunnelReport", (rs) => buildFunnelReport(rs, { now: NOW, minSample: 1 })],
      ["buildSessionFunnel", (rs) => buildSessionFunnel(rs, { minSample: 1 })],
      ["returnRateAfterAnchor", (rs) => returnRateAfterAnchor(rs, new Map([["u", "2026-06-08"]]), 1, NOW, 1)],
      ["buildRepairOutcomeRows", (rs) => buildRepairOutcomeRows([], [], rs)],
      ["buildRepairOutcomeFunnel", (rs) => buildRepairOutcomeFunnel([], [], rs, { now: NOW, minSample: 1 })],
      ["summarizeFeedbackMissed", (rs) => summarizeFeedbackMissed(rs, 1)],
    ];
    for (const [name, read] of readers) {
      expect(read(asDates), name).toEqual(read(rows));
    }
  });
});

describe("unreadable created_at", () => {
  const NOW = "2026-06-15T12:00:00Z";

  // dayOf() yields "" for these; addDays()/weekStartOf() then threw
  // "Invalid time value" and took down the whole analytics page. Unreadable
  // evidence must be dropped, never guessed or stamped with "now".
  it("drops malformed rows instead of throwing or inventing a day", () => {
    const bad = [
      row("u", "daily_viewed", "not-a-date"),
      row("u", "daily_viewed", "2026-02-30T00:00:00Z"), // rolls to March in Date.parse
      row("u", "daily_viewed", ""),
      { ...row("u", "daily_viewed", "x"), created_at: new Date("nope") as unknown as string },
    ];
    const good = row("u", "daily_viewed", "2026-06-08T09:00:00Z");
    const readers: Array<[string, (rs: FunnelEventRow[]) => unknown]> = [
      ["returnRate", (rs) => returnRate(rs, 1, NOW, 1)],
      ["repairRetentionComparison", (rs) => repairRetentionComparison(rs, NOW, 1)],
      ["buildWeeklyCohorts", (rs) => buildWeeklyCohorts(rs, NOW, 2)],
      ["buildWeeklyLoop", (rs) => buildWeeklyLoop(rs, NOW, 2)],
    ];
    for (const [name, read] of readers) {
      expect(() => read(bad), name).not.toThrow();
      expect(read([...bad, good]), name).toEqual(read([good]));
    }
  });
});

describe("buildFunnelReport", () => {
  it("computes the today→start rate over distinct users", () => {
    const rows = [
      ...event(["a", "b", "c", "d", "e"], "daily_viewed", "2026-06-14T09:00:00Z"),
      ...event(["a", "b", "c"], "sprint_started", "2026-06-14T09:05:00Z", { format: "sprint" }),
      ...event(["c", "a"], "sprint_started", "2026-06-14T09:05:00Z", { format: "sprint" }), // repeat user
    ];
    const report = buildFunnelReport(rows, { now: NOW, minSample: 3 });
    expect(report.dailyViewed).toBe(5);
    expect(report.startRate.numerator).toBe(3);
    expect(report.startRate.denominator).toBe(5);
    expect(report.startRate.rate).toBeCloseTo(0.6);
  });

  it("computes sprint vs full completion separately by format", () => {
    const rows = [
      ...event(["a", "b", "c", "d", "e"], "sprint_started", "2026-06-14T09:00:00Z", { format: "sprint" }),
      ...event(["a", "b"], "debate_completed", "2026-06-14T09:30:00Z", { format: "sprint" }),
      ...event(["x", "y", "z"], "full_debate_started", "2026-06-14T10:00:00Z", { format: "full" }),
      ...event(["x"], "debate_completed", "2026-06-14T11:00:00Z", { format: "full" }),
    ];
    const report = buildFunnelReport(rows, { now: NOW, minSample: 2 });
    expect(report.sprintCompletion.rate).toBeCloseTo(0.4);
    expect(report.fullCompletion.rate).toBeCloseTo(1 / 3);
    // Combined top line: 3 completed of 8 started.
    expect(report.debateCompletion.numerator).toBe(3);
    expect(report.debateCompletion.denominator).toBe(8);
    expect(report.debateCompletion.rate).toBeCloseTo(3 / 8);
  });

  it("computes repair start and SUCCESSFUL completion through the funnel", () => {
    const rows = [
      ...event(["a", "b", "c", "d", "e"], "debate_completed", "2026-06-14T09:30:00Z"),
      ...event(["a", "b", "c"], "repair_started", "2026-06-14T09:35:00Z"),
      ...event(["a", "c"], "repair_completed", "2026-06-14T09:40:00Z"),
      // Historical failed retry: this used to be emitted as repair_completed.
      row("b", "repair_completed", "2026-06-14T09:39:00Z", { reason: "retry" }),
    ];
    const report = buildFunnelReport(rows, { now: NOW, minSample: 2 });
    expect(report.repairStart.rate).toBeCloseTo(0.6);
    expect(report.repairCompletion.rate).toBeCloseTo(2 / 3);
  });

  it("recognises legacy/success completions but rejects historical retry completions", () => {
    expect(isSuccessfulRepairCompletion(row("u", "repair_demonstrated", "2026-06-14T09:40:00Z"))).toBe(true);
    expect(isSuccessfulRepairCompletion(row("u", "repair_completed", "2026-06-14T09:40:00Z"))).toBe(true);
    expect(
      isSuccessfulRepairCompletion(
        row("u", "repair_completed", "2026-06-14T09:40:00Z", { reason: "succeeded" }),
      ),
    ).toBe(true);
    expect(
      isSuccessfulRepairCompletion(
        row("u", "repair_completed", "2026-06-14T09:40:00Z", { reason: "retry" }),
      ),
    ).toBe(false);
    expect(isRepairAttempt(row("u", "repair_attempted", "2026-06-14T09:39:00Z"))).toBe(true);
    expect(isRepairAttempt(row("u", "repair_completed", "2026-06-14T09:39:00Z"))).toBe(true);
  });

  it("keeps prompted repair and later retest outcomes as distinct funnel steps", () => {
    const users = ["a", "b", "c", "d", "e"];
    const rows = [
      ...event(users, "debate_completed", "2026-06-10T09:00:00Z"),
      ...event(users, "repair_started", "2026-06-10T09:01:00Z"),
      ...event(["a", "b", "c", "d"], "repair_attempted", "2026-06-10T09:02:00Z"),
      ...event(["a", "b", "c"], "repair_demonstrated", "2026-06-10T09:03:00Z"),
      ...event(["a", "b"], "retest_started", "2026-06-11T09:00:00Z"),
      ...event(["a", "b"], "retest_completed", "2026-06-11T09:20:00Z"),
      ...event(["a"], "retest_skill_demonstrated", "2026-06-11T09:20:00Z"),
    ];
    const report = buildFunnelReport(rows, { now: NOW, minSample: 1 });
    expect(report.repairAttempt.rate).toBeCloseTo(4 / 5);
    expect(report.repairDemonstration.rate).toBeCloseTo(3 / 4);
    expect(report.retestStart.rate).toBeCloseTo(2 / 3);
    expect(report.retestCompletion.rate).toBe(1);
    expect(report.retestSkillDemonstrated.rate).toBeCloseTo(1 / 2);
  });

  it("counts full-analysis opens and challenge-me reasons", () => {
    const rows = [
      ...event(["a", "b", "c", "d", "e"], "debate_completed", "2026-06-14T09:30:00Z"),
      ...event(["a", "b"], "full_analysis_opened", "2026-06-14T09:36:00Z"),
      ...event(["a"], "challenge_me_selected", "2026-06-14T09:00:00Z", { reason: "side-balance" }),
      ...event(["b", "c"], "challenge_me_selected", "2026-06-14T09:01:00Z", { reason: "side-balance" }),
      ...event(["d"], "challenge_me_selected", "2026-06-14T09:02:00Z", { reason: "random-cold-start" }),
    ];
    const report = buildFunnelReport(rows, { now: NOW, minSample: 2 });
    expect(report.fullAnalysisOpen.rate).toBeCloseTo(0.4);
    expect(report.challengeMe.numerator).toBe(4);
    expect(report.challengeMeReasons).toEqual([
      { reason: "side-balance", count: 3 },
      { reason: "random-cold-start", count: 1 },
    ]);
  });

  it("tracks friend-challenge creation and acceptance", () => {
    const rows = [
      ...event(["a", "b", "c", "d", "e"], "challenge_link_created", "2026-06-14T09:00:00Z"),
      ...event(["f", "a", "b", "c"], "challenge_link_accepted", "2026-06-15T09:00:00Z"),
    ];
    const report = buildFunnelReport(rows, { now: NOW, minSample: 3 });
    expect(report.friendChallenges.createdEvents).toBe(5);
    expect(report.friendChallenges.acceptedEvents).toBe(4);
    expect(report.friendChallenges.acceptRate.rate).toBeCloseTo(0.8);
  });

  it("refuses to report rates below the minimum sample", () => {
    const rows = [
      ...event(["a", "b"], "daily_viewed", "2026-06-14T09:00:00Z"),
      ...event(["a"], "sprint_started", "2026-06-14T09:05:00Z", { format: "sprint" }),
    ];
    const report = buildFunnelReport(rows, { now: NOW, minSample: 5 });
    expect(report.startRate.rate).toBeNull();
    expect(report.startRate.note).toMatch(/not yet measurable/);
    expect(report.startRate.numerator).toBe(1);
    expect(report.startRate.denominator).toBe(2);
  });

  it("respects the analysis window", () => {
    const rows = [
      ...event(["a", "b", "c", "d", "e"], "daily_viewed", "2026-06-14T09:00:00Z"),
      ...event(["a", "b", "c", "d", "e"], "daily_viewed", "2020-01-01T09:00:00Z"), // far outside 90d window
      ...event(["a", "b", "c", "d"], "sprint_started", "2026-06-14T09:05:00Z", { format: "sprint" }),
    ];
    const report = buildFunnelReport(rows, { now: NOW, windowDays: 90, minSample: 3 });
    expect(report.eventsAnalysed).toBe(9); // 5 + 4, old rows excluded
  });
});

describe("session conversion (per-debate funnel)", () => {
  function debateRows(
    user: string,
    debateId: string,
    opts: { started?: boolean; startedName?: string; completed?: boolean; completedFormat?: string; repairStarted?: boolean; repairCompleted?: boolean; analysisOpened?: boolean; at?: string } = {},
  ): FunnelEventRow[] {
    const at = opts.at ?? "2026-06-14T09:00:00Z";
    const isSprint = (opts.startedName ?? "sprint_started") === "sprint_started";
    const rows: FunnelEventRow[] = [];
    if (opts.started !== false) {
      rows.push(row(user, opts.startedName ?? "sprint_started", at, { format: isSprint ? "sprint" : "full", debate_id: debateId }));
    }
    if (opts.completed) {
      rows.push(row(user, "debate_completed", at, { format: opts.completedFormat ?? (isSprint ? "sprint" : "full"), debate_id: debateId }));
    }
    if (opts.repairStarted) rows.push(row(user, "repair_started", at, { debate_id: debateId }));
    if (opts.repairCompleted) rows.push(row(user, "repair_completed", at, { debate_id: debateId }));
    if (opts.analysisOpened) rows.push(row(user, "full_analysis_opened", at, { debate_id: debateId }));
    return rows;
  }

  it("reports session completion separately from user conversion", () => {
    // One user starts 10 sprints and completes only 1.
    const rows: FunnelEventRow[] = [];
    for (let i = 0; i < 10; i++) {
      rows.push(...debateRows("u1", `d-${i}`, { completed: i === 0, at: `2026-06-${10 + i}T09:00:00Z` }));
    }
    const report = buildFunnelReport(rows, { now: NOW, minSample: 1 });
    // User conversion: the user completed ≥1 sprint → 100% (a single user is
    // the whole denominator, so this reads as full success — which is exactly
    // why session conversion exists).
    expect(report.sprintCompletion.rate).toBe(1);
    // Session conversion: 1 of 10 debates completed → 10%.
    expect(report.sessions.sprintCompletion.denominator).toBe(10);
    expect(report.sessions.sprintCompletion.numerator).toBe(1);
    expect(report.sessions.sprintCompletion.rate).toBe(0.1);
    expect(report.sessions.debates).toBe(10);
  });

  it("separates sprint and full sessions by start format", () => {
    const rows = [
      ...debateRows("u1", "d-s1", { completed: true, at: "2026-06-10T09:00:00Z" }),
      ...debateRows("u1", "d-s2", { completed: false, at: "2026-06-11T09:00:00Z" }),
      ...debateRows("u1", "d-f1", { startedName: "full_debate_started", completed: true, completedFormat: "full", at: "2026-06-12T09:00:00Z" }),
      ...debateRows("u1", "d-f2", { startedName: "full_debate_started", completed: false, at: "2026-06-13T09:00:00Z" }),
    ];
    const report = buildFunnelReport(rows, { now: NOW, minSample: 2 });
    expect(report.sessions.sprintCompletion.rate).toBeCloseTo(0.5);
    expect(report.sessions.fullCompletion.rate).toBeCloseTo(0.5);
    expect(report.sessions.debateCompletion.numerator).toBe(2);
    expect(report.sessions.debateCompletion.denominator).toBe(4);
    expect(report.sessions.coverage).toBe(1);
  });

  it("measures successful repair and analysis steps per session", () => {
    const rows = [
      ...debateRows("u1", "d-1", { completed: true, repairStarted: true, repairCompleted: true, analysisOpened: true, at: "2026-06-10T09:00:00Z" }),
      ...debateRows("u1", "d-2", { completed: true, repairStarted: true, repairCompleted: false, analysisOpened: false, at: "2026-06-11T09:00:00Z" }),
      // Historical failed retry on d-2 must not turn the session into a completion.
      row("u1", "repair_completed", "2026-06-11T09:05:00Z", { debate_id: "d-2", reason: "retry" }),
      ...debateRows("u2", "d-3", { completed: true, repairStarted: false, repairCompleted: false, analysisOpened: false, at: "2026-06-12T09:00:00Z" }),
    ];
    const report = buildFunnelReport(rows, { now: NOW, minSample: 2 });
    expect(report.sessions.repairStart.rate).toBeCloseTo(2 / 3);
    expect(report.sessions.repairCompletion.rate).toBe(0.5);
    expect(report.sessions.fullAnalysisOpen.rate).toBeCloseTo(1 / 3);
  });

  it("excludes legacy events without a session id and reports coverage", () => {
    const rows = [
      // Legacy row (pre-migration-005): no debate_id.
      row("u1", "sprint_started", "2026-06-10T09:00:00Z", { format: "sprint" }),
      row("u1", "debate_completed", "2026-06-10T09:30:00Z", { format: "sprint" }),
      // Session-tagged rows.
      ...debateRows("u2", "d-1", { completed: true, at: "2026-06-12T09:00:00Z" }),
      ...debateRows("u2", "d-2", { completed: false, at: "2026-06-13T09:00:00Z" }),
    ];
    const report = buildFunnelReport(rows, { now: NOW, minSample: 2 });
    expect(report.sessions.debates).toBe(2); // legacy rows excluded
    expect(report.sessions.sprintCompletion.denominator).toBe(2);
    expect(report.sessions.coverage).toBeLessThan(1);
    expect(report.sessions.note).toMatch(/predate session ids/);
  });

  it("stays below the minimum sample threshold for sessions too", () => {
    const rows = [...debateRows("u1", "d-1", { completed: false })];
    const report = buildFunnelReport(rows, { now: NOW });
    expect(report.sessions.sprintCompletion.rate).toBeNull();
    expect(report.sessions.sprintCompletion.note).toMatch(/not yet measurable/);
  });
});

describe("returnRate (D1/D7)", () => {
  it("counts only users with a full N-day window as eligible", () => {
    const rows = [
      // user a: first activity Jun 1, returned Jun 2 → D1-eligible AND returned
      row("a", "daily_viewed", "2026-06-01T09:00:00Z"),
      row("a", "daily_viewed", "2026-06-02T09:00:00Z"),
      // user b: first activity Jun 1, no return → eligible, churned
      row("b", "daily_viewed", "2026-06-01T09:00:00Z"),
      // user c: first activity today → not yet eligible (pending)
      row("c", "daily_viewed", "2026-06-15T09:00:00Z"),
    ];
    const result = returnRate(rows, 1, NOW, 2);
    expect(result.eligibleUsers).toBe(2);
    expect(result.returnedUsers).toBe(1);
    expect(result.pendingUsers).toBe(1);
    expect(result.rate).toBeCloseTo(0.5);
  });

  it("requires N-day separation for D7", () => {
    const rows = [
      row("a", "daily_viewed", "2026-06-01T09:00:00Z"),
      row("a", "daily_viewed", "2026-06-08T09:00:00Z"), // exactly day+7
      row("b", "daily_viewed", "2026-06-01T09:00:00Z"),
      row("b", "daily_viewed", "2026-06-07T09:00:00Z"), // day+6 → not a D7 return
    ];
    const result = returnRate(rows, 7, NOW, 2);
    expect(result.eligibleUsers).toBe(2);
    expect(result.returnedUsers).toBe(1);
  });

  it("stays honest below the minimum sample", () => {
    const rows = [row("a", "daily_viewed", "2026-06-01T09:00:00Z")];
    const result = returnRate(rows, 1, NOW, 5);
    expect(result.rate).toBeNull();
    expect(result.note).toMatch(/not yet measurable/);
  });
});

describe("deeper product validation metrics", () => {
  it("timeToFirstValue: median hours from first view to first completed debate", () => {
    const rows = [
      ...event(["a", "b", "c", "d", "e"], "daily_viewed", "2026-06-10T09:00:00Z"),
      ...event(["a", "b", "c", "d", "e"], "debate_completed", "2026-06-10T11:00:00Z"), // 2h for all
      ...event(["f", "g", "h", "i", "j"], "daily_viewed", "2026-06-11T09:00:00Z"),
      ...event(["f", "g", "h", "i", "j"], "debate_completed", "2026-06-11T10:30:00Z"), // 1.5h
    ];
    const ttfv = timeToFirstValue(rows);
    expect(ttfv.users).toBe(10);
    // Proper median of [1.5×5, 2×5] = (1.5 + 2) / 2 = 1.75 → 1.8.
    expect(ttfv.medianHours).toBe(1.8);
  });

  it("timeToFirstValue stays below threshold with too few users", () => {
    const rows = [
      ...event(["a"], "daily_viewed", "2026-06-10T09:00:00Z"),
      ...event(["a"], "debate_completed", "2026-06-10T11:00:00Z"),
    ];
    const ttfv = timeToFirstValue(rows);
    expect(ttfv.medianHours).toBeNull();
    expect(ttfv.note).toMatch(/not yet measurable/);
  });

  it("completionTime: median minutes per session via debate_id", () => {
    const rows = [
      row("a", "sprint_started", "2026-06-12T09:00:00Z", { debate_id: "d1" }),
      row("a", "debate_completed", "2026-06-12T09:04:00Z", { debate_id: "d1" }),
      row("a", "sprint_started", "2026-06-12T10:00:00Z", { debate_id: "d2" }),
      row("a", "debate_completed", "2026-06-12T10:06:00Z", { debate_id: "d2" }),
    ];
    const ct = completionTime(rows, 2);
    expect(ct.sessions).toBe(2);
    // Proper median of even sample [4, 6] = 5.
    expect(ct.medianMinutes).toBe(5);
  });

  it("repairRetentionComparison compares repairers vs non-repairers, observationally", () => {
    const rows: FunnelEventRow[] = [];
    // 5 repairers: completed Jun 12, repaired, returned Jun 13.
    for (const u of ["a", "b", "c", "d", "e"]) {
      rows.push(row(u, "debate_completed", "2026-06-12T09:00:00Z"));
      rows.push(row(u, "repair_completed", "2026-06-12T09:30:00Z"));
      rows.push(row(u, "daily_viewed", "2026-06-13T09:00:00Z"));
    }
    // 5 non-repairers: completed Jun 12, no successful repair, no return.
    for (const u of ["f", "g", "h", "i", "j"]) {
      rows.push(row(u, "debate_completed", "2026-06-12T09:00:00Z"));
    }
    // A failed retry used to masquerade as repair completion. It must not move
    // user f into the repairer cohort.
    rows.push(row("f", "repair_completed", "2026-06-12T09:30:00Z", { reason: "retry" }));
    const comparison = repairRetentionComparison(rows, NOW);
    expect(comparison.repairers.users).toBe(5);
    expect(comparison.repairers.rate).toBe(1);
    expect(comparison.nonRepairers.users).toBe(5);
    expect(comparison.nonRepairers.rate).toBe(0);
    expect(comparison.note).toMatch(/Observational only/);
    expect(comparison.note).toMatch(/not evidence that repair causes retention/);
  });

  it("buildWeeklyCohorts: buckets users by Monday-start week with pending honesty", () => {
    // Jun 8 2026 is a Monday; Jun 15 is the current week.
    const rows = [
      ...event(["a", "b"], "daily_viewed", "2026-06-08T09:00:00Z"),      // week of Jun 8
      row("a", "daily_viewed", "2026-06-09T09:00:00Z"),                   // a returns D1; b does not
      ...event(["c", "d"], "daily_viewed", "2026-06-15T09:00:00Z"),      // current week: pending
    ];
    const cohorts = buildWeeklyCohorts(rows, NOW, 2);
    const lastWeek = cohorts.find((c) => c.weekStart === "2026-06-08");
    const thisWeek = cohorts.find((c) => c.weekStart === "2026-06-15");
    expect(lastWeek?.users).toBe(2);
    expect(lastWeek?.eligibleD1).toBe(2);
    expect(lastWeek?.returnedD1).toBe(1);
    // D7 not yet eligible for anyone (Jun 8 cohort reaches D7 on Jun 15 �
    // but only after 7 full days; Jun 8 + 7 = Jun 15, and "since" is exactly 7
    // for users first seen Jun 8 at 09:00 with today Jun 15 ? eligible).
    expect(thisWeek?.users).toBe(2);
    expect(thisWeek?.eligibleD1).toBe(0); // pending, not churned
  });
});

describe("truthful truncation (takeBounded + completenessNote)", () => {
  it("passes through short loads untouched", () => {
    expect(takeBounded([1, 2], 5)).toEqual({ rows: [1, 2], truncated: false });
    expect(takeBounded([1, 2, 3, 4, 5], 5)).toEqual({ rows: [1, 2, 3, 4, 5], truncated: false });
  });

  it("detects overflow at limit+1 and slices to the limit", () => {
    const result = takeBounded([1, 2, 3, 4, 5, 6], 5);
    expect(result.truncated).toBe(true);
    expect(result.rows).toEqual([1, 2, 3, 4, 5]);
  });

  it("names the affected metrics per truncated source", () => {
    expect(
      completenessNote({
        events: { loaded: 5, limit: 5, truncated: false },
        repairs: { loaded: 2, limit: 10, truncated: false },
        retests: { loaded: 1, limit: 10, truncated: false },
        debates: { loaded: 3, limit: 10, truncated: false },
        note: null,
      }),
    ).toBeNull();

    const note = completenessNote({
      events: { loaded: 20000, limit: 20000, truncated: true },
      repairs: { loaded: 2000, limit: 2000, truncated: true },
      retests: { loaded: 4000, limit: 4000, truncated: true },
      debates: { loaded: 120, limit: 120, truncated: true },
      note: null,
    })!;
    expect(note).toMatch(/funnel rate/);
    expect(note).toMatch(/repair effectiveness/);
    expect(note).toMatch(/deliberate retest/);
    expect(note).toMatch(/weakness recurrence/);
  });
});

describe("training-loop outcome funnel (repair → retest → recurrence → return)", () => {
  const T0 = "2026-06-01T12:00:00Z";
  const NOW2 = "2026-07-15T12:00:00Z";

  function repair(user: string, debate: string, kind: RepairKind, at: string): RepairRow {
    return { id: `${user}-${debate}-${kind}-${at}`, user_id: user, debate_id: debate, target_kind: kind, score: 80, succeeded: true, created_at: at };
  }

  function debateRow(
    user: string,
    debate: string,
    at: string,
    kinds: Record<string, number>,
    opps?: { majorClaims: number; opponentMoves: number; engagementRounds: number },
  ): DebateWeaknessRow {
    return {
      debateId: debate,
      userId: user,
      completedAt: at,
      kinds,
      opps: opps ?? { majorClaims: 2, opponentMoves: 2, engagementRounds: 2 },
    };
  }

  function ev(user: string, name: string, at: string, debate: string | null = null): FunnelEventRow {
    return { user_id: user, name, format: null, reason: null, debate_id: debate, created_at: at };
  }

  function retestRow(
    repairRow: RepairRow,
    debate: string,
    completedAt: string,
    overrides: Partial<RepairRetestAnalyticsRow> = {},
  ): RepairRetestAnalyticsRow {
    return {
      repair_result_id: repairRow.id!,
      user_id: repairRow.user_id,
      assigned_debate_id: debate,
      assigned_at: completedAt,
      completed_at: completedAt,
      observable: true,
      demonstrated: null,
      ...overrides,
    };
  }

  it("exposes acceptance, retest timing and the full recurrence sequence per repair", () => {
    const repairs = [repair("u1", "d0", "rebuttal", T0)];
    const debates = [
      debateRow("u1", "d0", "2026-05-31T12:00:00Z", { rebuttal: 1, dropped: 2 }),
      debateRow("u1", "d1", "2026-06-04T12:00:00Z", { rebuttal: 1, dropped: 1 }),
      debateRow("u1", "d2", "2026-06-10T12:00:00Z", { rebuttal: 0, dropped: 0 }),
    ];
    const events = [ev("u1", "repair_started", "2026-06-01T11:00:00Z", "d0")];
    const retests = [retestRow(repairs[0], "d1", "2026-06-04T12:00:00Z")];
    const rows = buildRepairOutcomeRows(repairs, debates, events, retests);
    expect(rows).toHaveLength(1);
    expect(rows[0].accepted).toBe(true);
    expect(rows[0].daysToRetest).toBe(3);
    expect(rows[0].firstRetestDebateId).toBe("d1");
    expect(rows[0].firstRetestRecurred).toBe(true);
    // Full chronological exposure base: d1 recurred, d2 clean.
    expect(rows[0].retestRecurrences).toEqual([true, false]);
    expect(rows[0].firstRecurrenceAtRetest).toBe(1);
    expect(rows[0].daysToFirstRecurrence).toBe(3);
    expect(rows[0].recurrencesAfterFirst).toBe(0);
    expect(rows[0].retestsAfterFirst).toBe(1);
    // Only 2 eligible retests: the 3-retest fixed window is not yet observable.
    expect(rows[0].recurredWithinFirstThree).toBeNull();
    expect(rows[0].eligibleRetests).toBe(2);
  });

  it("ignores debates and retests with unparseable timestamps instead of counting them as exposure", () => {
    const repairs = [repair("u1", "d0", "rebuttal", "2026-06-01T12:00:00Z")];
    const debates = [
      debateRow("u1", "d0", "2026-05-31T12:00:00Z", { rebuttal: 1 }),
      debateRow("u1", "d1", "2026-06-04T12:00:00Z", { rebuttal: 1 }),
      debateRow("u1", "dBad", "not-a-date", { rebuttal: 1 }),
    ];
    const events = [ev("u1", "repair_started", "2026-06-01T11:00:00Z", "d0")];
    const retests = [
      retestRow(repairs[0], "dBad", "garbage"),
      retestRow(repairs[0], "d1", "2026-06-04T12:00:00Z"),
    ];
    const rows = buildRepairOutcomeRows(repairs, debates, events, retests);
    expect(rows).toHaveLength(1);
    expect(rows[0].firstRetestDebateId).toBe("d1");
    expect(rows[0].retestRecurrences).toEqual([true]);
    expect(rows[0].eligibleRetests).toBe(1);
  });

  it("collapses retry submissions into one training-loop repair episode", () => {
    const repairs: RepairRow[] = [
      { ...repair("u1", "d0", "evidence", T0), score: 35, succeeded: false },
      { ...repair("u1", "d0", "evidence", "2026-06-01T12:05:00Z"), score: 82, succeeded: true },
      { ...repair("u1", "d0", "evidence", "2026-06-01T12:08:00Z"), score: 76, succeeded: true },
    ];
    const debates = [
      debateRow("u1", "d1", "2026-06-02T12:00:00Z", { evidence: 0 }),
    ];
    const events = [
      ev("u1", "repair_started", "2026-06-01T11:59:00Z", "d0"),
    ];

    const retests = [retestRow(repairs[1], "d1", "2026-06-02T12:00:00Z")];
    const rows = buildRepairOutcomeRows(repairs, debates, events, retests);
    expect(rows).toHaveLength(1);
    expect(rows[0].createdAt).toBe("2026-06-01T12:05:00Z");
    expect(rows[0].firstRetestDebateId).toBe("d1");

    const funnel = buildRepairOutcomeFunnel(repairs, debates, events, { now: NOW2, minSample: 1, retests });
    expect(funnel.attempts).toBe(3);
    expect(funnel.repairs).toBe(1);
    expect(funnel.retryAttemptsCollapsed).toBe(2);
    expect(funnel.acceptance.denominator).toBe(1);
    expect(funnel.retestsObserved).toBe(1);
    expect(funnel.note).toMatch(/first successful rewrite/i);
  });

  it("keeps failed-only repair episodes in conversion but out of retest outcomes", () => {
    const failed: RepairRow = {
      ...repair("u1", "d0", "evidence", T0),
      score: 30,
      succeeded: false,
    };
    const events = [ev("u1", "repair_started", "2026-06-01T11:59:00Z", "d0")];
    const funnel = buildRepairOutcomeFunnel(
      [failed],
      [debateRow("u1", "d1", "2026-06-02T12:00:00Z", { evidence: 0 })],
      events,
      { now: NOW2, minSample: 1 },
    );
    expect(funnel.repairs).toBe(0);
    expect(funnel.failedOnlyRepairs).toBe(1);
    expect(funnel.acceptance.denominator).toBe(1);
    expect(funnel.acceptance.numerator).toBe(1);
    expect(funnel.retestsObserved).toBe(0);
    expect(funnel.retestsPending).toBe(0);
  });

  it("measures later recurrence per eligible retest, not 'any later debate'", () => {
    // A long-exposure repair (weakness back once among six retests) and a
    // short one (back on its only second retest) are compared on the SAME
    // per-retest basis: more follow-up debates add denominator, so the
    // long-exposure user is not scored worse for having more chances.
    const repairs = [
      repair("long", "d0", "rebuttal", T0),
      repair("short", "d0", "rebuttal", T0),
    ];
    const debates = [
      debateRow("long", "r0", "2026-06-02T00:00:00Z", { rebuttal: 0 }),
      debateRow("long", "r1", "2026-06-03T00:00:00Z", { rebuttal: 0 }),
      debateRow("long", "r2", "2026-06-04T00:00:00Z", { rebuttal: 1 }),
      debateRow("long", "r3", "2026-06-05T00:00:00Z", { rebuttal: 0 }),
      debateRow("long", "r4", "2026-06-06T00:00:00Z", { rebuttal: 0 }),
      debateRow("long", "r5", "2026-06-07T00:00:00Z", { rebuttal: 0 }),
      debateRow("short", "s1", "2026-06-02T00:00:00Z", { rebuttal: 0 }),
      debateRow("short", "s2", "2026-06-03T00:00:00Z", { rebuttal: 1 }),
    ];
    const retests = [
      retestRow(repairs[0], "r0", "2026-06-02T00:00:00Z"),
      retestRow(repairs[1], "s1", "2026-06-02T00:00:00Z"),
    ];
    const rows = buildRepairOutcomeRows(repairs, debates, [], retests);
    const long = rows.find((r) => r.userId === "long")!;
    const short = rows.find((r) => r.userId === "short")!;
    expect(long.retestRecurrences).toEqual([false, false, true, false, false, false]);
    expect(long.firstRecurrenceAtRetest).toBe(3);
    expect(long.recurrencesAfterFirst).toBe(1);
    expect(long.retestsAfterFirst).toBe(5);
    expect(long.recurredWithinFirstThree).toBe(true);
    expect(short.recurrencesAfterFirst).toBe(1);
    expect(short.retestsAfterFirst).toBe(1);
    expect(short.recurredWithinFirstThree).toBeNull();
    // Pooled density: 2 recurrences across 6 post-first retests = 1/3.
    const funnel = buildRepairOutcomeFunnel(repairs, debates, [], { now: NOW2, minSample: 2, retests });
    expect(funnel.recurrencePerEligibleRetest.numerator).toBe(2);
    expect(funnel.recurrencePerEligibleRetest.denominator).toBe(6);
    expect(funnel.recurrencePerEligibleRetest.rate).toBeCloseTo(1 / 3, 3);
    expect(funnel.recurrencePerEligibleRetest.note).toMatch(/pooled over 6/);
  });

  it("restricts the first-three window to repairs with that exposure, never guessing", () => {
    const repairs = [repair("u1", "d0", "rebuttal", T0)];
    const debates = [debateRow("u1", "d1", "2026-06-04T12:00:00Z", { rebuttal: 0 })];
    const retests = [retestRow(repairs[0], "d1", "2026-06-04T12:00:00Z")];
    const funnel = buildRepairOutcomeFunnel(repairs, debates, [], { now: NOW2, minSample: 1, retests });
    expect(funnel.firstThreeExposure.denominator).toBe(0);
    expect(funnel.firstThreeExposure.rate).toBeNull();
    expect(funnel.firstThreeExposure.belowWindow).toBe(1);
  });

  it("treats observed-but-not-recurring repairs as censored, not clean", () => {
    const repairs = [
      repair("u1", "d0", "rebuttal", T0),
      repair("u2", "d0", "rebuttal", T0),
      repair("u3", "d0", "rebuttal", T0),
    ];
    const debates = [
      debateRow("u1", "x1", "2026-06-02T12:00:00Z", { rebuttal: 0 }),
      debateRow("u2", "x1", "2026-06-02T12:00:00Z", { rebuttal: 1 }),
      debateRow("u3", "x1", "2026-06-02T12:00:00Z", { rebuttal: 1 }),
    ];
    const retests = [
      retestRow(repairs[0], "x1", "2026-06-02T12:00:00Z"),
      retestRow(repairs[1], "x1", "2026-06-02T12:00:00Z"),
      retestRow(repairs[2], "x1", "2026-06-02T12:00:00Z"),
    ];
    const funnel = buildRepairOutcomeFunnel(repairs, debates, [], { now: NOW2, minSample: 1, retests });
    expect(funnel.timeToFirstRecurrence.observedRepairs).toBe(2);
    expect(funnel.timeToFirstRecurrence.censoredRepairs).toBe(1);
    expect(funnel.timeToFirstRecurrence.medianDays).toBe(1);
    expect(funnel.opportunitiesBeforeRecurrence.median).toBe(0);
  });

  it("keeps measurable repair kinds honest through the same recurrence guards", () => {
    // Clarity/Engagement used to be here as the detector-less kind. It now has
    // a deterministic detector (unanswered engagement rounds), so it must be
    // measured exactly like every other kind — and the guard that used to hold
    // it out now has to hold it IN, with the same opportunity discipline.
    const repairs = [repair("u1", "d0", "clarity", T0)];
    // The retest debate offers one engagement round and the weakness recurred.
    const debates = [
      debateRow("u1", "d1", "2026-06-04T12:00:00Z", { clarity: 1 }, { majorClaims: 1, opponentMoves: 1, engagementRounds: 1 }),
    ];
    const retests = [retestRow(repairs[0], "d1", "2026-06-04T12:00:00Z")];
    const rows = buildRepairOutcomeRows(repairs, debates, [], retests);
    expect(rows).toHaveLength(1);
    expect(rows[0].measurable).toBe(true);
    expect(rows[0].firstRetestRecurred).toBe(true);

    const funnel = buildRepairOutcomeFunnel(repairs, debates, [], { now: NOW2, minSample: 1, retests });
    expect(funnel.firstRetestRecurrence.numerator).toBe(1);
    expect(funnel.firstRetestRecurrence.denominator).toBe(1);
    expect(funnel.retestTiming.prompted.repairs).toBe(1);
  });

  it("still refuses to read a missing engagement opportunity as non-recurrence", () => {
    // The kind IS measurable now, so `measurable` is true — but the retest
    // offered no engagement round, so there is no reading to record. The
    // recurrence flag stays null and the row drops out of the denominator.
    // `false` here would claim a measured non-recurrence that never happened.
    const repairs = [repair("u1", "d0", "clarity", T0)];
    const debates = [
      debateRow("u1", "d1", "2026-06-04T12:00:00Z", { clarity: 0 }, { majorClaims: 1, opponentMoves: 0, engagementRounds: 0 }),
    ];
    const retests = [retestRow(repairs[0], "d1", "2026-06-04T12:00:00Z")];
    const rows = buildRepairOutcomeRows(repairs, debates, [], retests);
    expect(rows[0].measurable).toBe(true);
    expect(rows[0].firstRetestRecurred).toBeNull();

    const funnel = buildRepairOutcomeFunnel(repairs, debates, [], { now: NOW2, minSample: 1, retests });
    expect(funnel.firstRetestRecurrence.numerator).toBe(0);
    expect(funnel.firstRetestRecurrence.denominator).toBe(0);
  });

  it("compares prompted and incidental retest timing with per-arm sample gates", () => {
    // 3 prompted repairs (explicit durable retest assignment) vs 3 incidental
    // ones (no assignment; measured only through ordinary follow-up debates).
    const promptedRepairs = [1, 2, 3].map((n) => repair(`p${n}`, `d0-p${n}`, "rebuttal", T0));
    const incidentalRepairs = [1, 2, 3].map((n) => repair(`i${n}`, `d0-i${n}`, "rebuttal", T0));
    const debates = [
      ...promptedRepairs.map((_, idx) =>
        // Prompted arm: weakness back for one of the three on day 1.
        debateRow(`p${idx + 1}`, `rp${idx + 1}`, "2026-06-02T12:00:00Z", { rebuttal: idx === 0 ? 1 : 0 }),
      ),
      ...incidentalRepairs.map((_, idx) =>
        // Incidental arm: the follow-up debate arrives 9 days later (vs 1).
        debateRow(`i${idx + 1}`, `ri${idx + 1}`, "2026-06-10T12:00:00Z", { rebuttal: idx === 0 ? 1 : 0 }),
      ),
    ];
    const retests = promptedRepairs.map((r, idx) =>
      retestRow(r, `rp${idx + 1}`, "2026-06-02T12:00:00Z"),
    );

    const rows = buildRepairOutcomeRows([...promptedRepairs, ...incidentalRepairs], debates, [], retests);
    const prompted = rows.filter((r) => r.userId.startsWith("p"));
    const incidental = rows.filter((r) => r.userId.startsWith("i"));
    expect(prompted.every((r) => r.measurable)).toBe(true);
    expect(incidental.every((r) => r.hasAssignment === false)).toBe(true);
    expect(incidental.every((r) => r.firstRetestDebateId === null)).toBe(true);
    // The incidental row measures recurrence through its own follow-up field.
    expect(incidental[0].incidentalRecurred).toBe(true);
    expect(incidental[0].incidentalDaysToFirstEligible).toBe(9);
    // Prompted rows carry daysToRetest; incidental rows don't get a retest.
    expect(prompted[0].daysToRetest).toBe(1);
    expect(incidental[0].daysToRetest).toBeNull();

    const funnel = buildRepairOutcomeFunnel(
      [...promptedRepairs, ...incidentalRepairs],
      debates,
      [],
      { now: NOW2, minSample: 3, retests },
    );
    expect(funnel.retestTiming.prompted.repairs).toBe(3);
    expect(funnel.retestTiming.prompted.measured).toBe(3);
    expect(funnel.retestTiming.prompted.recurred).toBe(1);
    expect(funnel.retestTiming.prompted.medianDaysToRetest).toBe(1);
    expect(funnel.retestTiming.prompted.rate).toBeCloseTo(1 / 3, 3);
    expect(funnel.retestTiming.incidental.repairs).toBe(3);
    expect(funnel.retestTiming.incidental.measured).toBe(3);
    expect(funnel.retestTiming.incidental.recurred).toBe(1);
    expect(funnel.retestTiming.incidental.medianDaysToRetest).toBe(9);
    expect(funnel.retestTiming.incidental.rate).toBeCloseTo(1 / 3, 3);
    expect(funnel.retestTiming.note).toMatch(/Observational arm comparison/);
  });

  it("reports no one-armed retest-timing rate when an arm is below sample", () => {
    const promptedRepairs = [1, 2].map((n) => repair(`p${n}`, `d0-p${n}`, "rebuttal", T0));
    const debates = promptedRepairs.map((_, idx) =>
      debateRow(`p${idx + 1}`, `rp${idx + 1}`, "2026-06-02T12:00:00Z", { rebuttal: 0 }),
    );
    const retests = promptedRepairs.map((r, idx) => retestRow(r, `rp${idx + 1}`, "2026-06-02T12:00:00Z"));
    const funnel = buildRepairOutcomeFunnel(promptedRepairs, debates, [], {
      now: NOW2,
      minSample: 3,
      retests,
    });
    expect(funnel.retestTiming.prompted.measured).toBe(2);
    expect(funnel.retestTiming.prompted.rate).toBeNull();
    expect(funnel.retestTiming.incidental.measured).toBe(0);
    expect(funnel.retestTiming.incidental.rate).toBeNull();
    expect(funnel.retestTiming.note).toMatch(/not yet comparable/);
  });

  it("marks repairs with no later eligible debate as pending (never as clean)", () => {
    const repairs = [repair("u1", "d0", "rebuttal", T0)];
    const debates = [debateRow("u1", "d0", "2026-05-31T12:00:00Z", { rebuttal: 1 })];
    const rows = buildRepairOutcomeRows(repairs, debates, []);
    expect(rows[0].firstRetestRecurred).toBeNull();
    expect(rows[0].daysToRetest).toBeNull();
    expect(rows[0].eligibleRetests).toBe(0);
    const funnel = buildRepairOutcomeFunnel(repairs, debates, [], { now: NOW2, minSample: 1 });
    expect(funnel.retestsPending).toBe(1);
    expect(funnel.firstRetestRecurrence.rate).toBeNull();
  });

  it("excludes failed-only repair episodes from retest and retention outcomes", () => {
    const failed = { ...repair("u1", "d0", "evidence", T0), score: 30, succeeded: false };
    const debates = [debateRow("u1", "d1", "2026-06-04T12:00:00Z", { evidence: 0 })];
    const rows = buildRepairOutcomeRows([failed], debates, []);
    expect(rows).toEqual([]);
    const funnel = buildRepairOutcomeFunnel([failed], debates, [], { now: NOW2, minSample: 1 });
    expect(funnel.attempts).toBe(1);
    expect(funnel.failedOnlyRepairs).toBe(1);
    expect(funnel.repairs).toBe(0);
    expect(funnel.retestsObserved).toBe(0);
    expect(funnel.retestsPending).toBe(0);
  });

  it("uses the explicit assigned debate even when an earlier eligible debate exists", () => {
    const r = repair("u1", "d0", "evidence", T0);
    const debates = [
      debateRow("u1", "incidental", "2026-06-02T12:00:00Z", { evidence: 1 }),
      debateRow("u1", "assigned", "2026-06-04T12:00:00Z", { evidence: 0 }),
    ];
    const retests = [retestRow(r, "assigned", "2026-06-04T12:00:00Z")];
    const rows = buildRepairOutcomeRows([r], debates, [], retests);
    expect(rows[0].firstRetestDebateId).toBe("assigned");
    expect(rows[0].daysToRetest).toBe(3);
    expect(rows[0].firstRetestRecurred).toBe(false);
  });

  it("gates every rate on the minimum sample with explicit denominators", () => {
    const repairs = [repair("u1", "d0", "rebuttal", T0)];
    const debates = [debateRow("u1", "d1", "2026-06-04T12:00:00Z", { rebuttal: 0, dropped: 0 })];
    const retests = [retestRow(repairs[0], "d1", "2026-06-04T12:00:00Z")];
    const funnel = buildRepairOutcomeFunnel(repairs, debates, [], { now: NOW2, minSample: 5, retests });
    expect(funnel.acceptance.rate).toBeNull();
    expect(funnel.acceptance.denominator).toBe(1);
    expect(funnel.firstRetestRecurrence.rate).toBeNull();
    expect(funnel.recurrencePerEligibleRetest.rate).toBeNull();
    expect(funnel.note).toMatch(/Observational only/);
  });

  it("computes post-repair D1 return anchored at first repair, with pending windows", () => {
    const repairs = [
      repair("u1", "d0", "rebuttal", "2026-06-01T12:00:00Z"),
      repair("u2", "d9", "rebuttal", "2026-07-14T12:00:00Z"),
    ];
    const events = [
      ev("u1", "repair_completed", "2026-06-01T12:00:00Z", "d0"),
      ev("u1", "daily_viewed", "2026-06-02T09:00:00Z"),
      ev("u2", "repair_completed", "2026-07-14T12:00:00Z", "d9"),
    ];
    const funnel = buildRepairOutcomeFunnel(repairs, [], events, { now: "2026-07-15T12:00:00Z", minSample: 1 });
    // u1's anchor (Jun 1) has a full D1 window and returned; u2's anchor
    // (Jul 14) targets today, which counts as a full window by the same
    // convention as returnRate — no event yet, so not returned.
    expect(funnel.postRepairReturn.d1.eligibleUsers).toBe(2);
    expect(funnel.postRepairReturn.d1.returnedUsers).toBe(1);
    expect(funnel.postRepairReturn.d1.pendingUsers).toBe(0);
    expect(funnel.postRepairReturn.d1.rate).toBe(0.5);
    // u2's anchor is too recent for D30 (pending); u1's anchor is eligible.
    expect(funnel.postRepairReturn.d30.pendingUsers).toBe(1);
    expect(funnel.postRepairReturn.d30.eligibleUsers).toBe(1);
  });

  it("anchors post-repair return at the first PARSEABLE repair, never a malformed stamp", () => {
    const repairs = [
      repair("u1", "d0", "rebuttal", "not-a-timestamp"),
      repair("u1", "d1", "rebuttal", "2026-06-01T12:00:00.000Z"),
    ];
    const events = [ev("u1", "daily_viewed", "2026-06-02T09:00:00.000Z")];
    const funnel = buildRepairOutcomeFunnel(repairs, [], events, { now: "2026-07-15T12:00:00.000Z", minSample: 1 });
    expect(funnel.postRepairReturn.d1.eligibleUsers).toBe(1);
    expect(funnel.postRepairReturn.d1.returnedUsers).toBe(1);
  });

  it("splits post-repair D7 return by arm with per-arm sample gates, never pooling", () => {
    // 3 users whose first repairs got a durable assignment (prompted arm),
    // 3 whose first repairs had no assignment (incidental arm). Nobody returned on day 7.
    // The honest read is "not comparable" at the shared sample floor for D7.
    const promptedRepairs = [1, 2, 3].map((n) => repair(`u${n}`, `p${n}`, "rebuttal", T0));
    const incidentalRepairs = [4, 5, 6].map((n) => repair(`u${n}`, `i${n}`, "rebuttal", T0));
    const debates = [
      // Prompted reps: an assigned observable follow-up arrives day 1.
      ...promptedRepairs.map((r, idx) => debateRow(`u${idx + 1}`, `p1-${idx + 1}`, "2026-06-02T12:00:00Z", { rebuttal: 0 })),
      // Incidental reps: an ordinary follow-up with opportunity, also day 1.
      ...incidentalRepairs.map((r, idx) => debateRow(`u${idx + 4}`, `i1-${idx + 1}`, "2026-06-02T12:00:00Z", { rebuttal: 0 })),
    ];
    const retests = promptedRepairs.map((r, idx) => retestRow(r, `p1-${idx + 1}`, "2026-06-02T12:00:00Z"));
    // No day-7 events for anyone — both D7 rates should be 0 but still counted.
    const events = [
      ...promptedRepairs.map((r) => ev(r.user_id, "repair_completed", T0, r.debate_id)),
      ...incidentalRepairs.map((r) => ev(r.user_id, "repair_completed", T0, r.debate_id)),
    ];
    const funnel = buildRepairOutcomeFunnel([...promptedRepairs, ...incidentalRepairs], debates, events, {
      now: NOW2,
      minSample: 3,
      retests,
    });
    expect(funnel.postRepairReturnByArm.prompted.d7.eligibleUsers).toBe(3);
    expect(funnel.postRepairReturnByArm.prompted.d7.returnedUsers).toBe(0);
    expect(funnel.postRepairReturnByArm.prompted.d7.rate).toBe(0);
    expect(funnel.postRepairReturnByArm.incidental.d7.eligibleUsers).toBe(3);
    expect(funnel.postRepairReturnByArm.incidental.d7.returnedUsers).toBe(0);
    expect(funnel.postRepairReturnByArm.incidental.d7.rate).toBe(0);
    // Comparable but honest: the pooled D1 stays at the same anchors.
    expect(funnel.postRepairReturn.d1.eligibleUsers).toBe(6);
  });

  it("refuses a pooled D7 claim when an arm is below the sample floor", () => {
    const promptedRepairs = [1, 2].map((n) => repair(`u${n}`, `p${n}`, "rebuttal", T0));
    const incidentalRepairs = [3].map((n) => repair(`u${n}`, `i${n}`, "rebuttal", T0));
    const debates = [
      ...promptedRepairs.map((r, idx) => debateRow(`u${idx + 1}`, `p1-${idx + 1}`, "2026-06-02T12:00:00Z", { rebuttal: 0 })),
      ...incidentalRepairs.map((_, idx) => debateRow(`u${idx + 3}`, `i1-${idx + 1}`, "2026-06-02T12:00:00Z", { rebuttal: 0 })),
    ];
    const retests = promptedRepairs.map((r, idx) => retestRow(r, `p1-${idx + 1}`, "2026-06-02T12:00:00Z"));
    const events = [...promptedRepairs, ...incidentalRepairs].map((r) => ev(r.user_id, "repair_completed", T0, r.debate_id));
    const funnel = buildRepairOutcomeFunnel([...promptedRepairs, ...incidentalRepairs], debates, events, {
      now: NOW2,
      minSample: 3,
      retests,
    });
    // Only 2 prompted anchors and 1 incidental — both below floor independently.
    expect(funnel.postRepairReturnByArm.prompted.d7.eligibleUsers).toBe(2);
    expect(funnel.postRepairReturnByArm.prompted.d7.rate).toBeNull();
    expect(funnel.postRepairReturnByArm.incidental.d7.eligibleUsers).toBe(1);
    expect(funnel.postRepairReturnByArm.incidental.d7.rate).toBeNull();
    // The note names the floor rather than reporting a one-armed rate.
    expect(funnel.postRepairReturnByArm.note).toMatch(/not yet comparable/);
  });

  it("returnRateAfterAnchor counts only full windows as eligible", () => {
    const events = [
      ev("u1", "daily_viewed", "2026-06-02T09:00:00Z"),
      ev("u2", "daily_viewed", "2026-07-10T09:00:00Z"),
    ];
    const anchors = new Map([
      ["u1", "2026-06-01T12:00:00Z"],
      ["u2", "2026-07-14T12:00:00Z"],
    ]);
    const r = returnRateAfterAnchor(events, anchors, 7, "2026-07-15T12:00:00Z", 1);
    // u1's anchor is 44 days old (eligible, no D7 return); u2's is 1 day old
    // (pending for a 7-day window).
    expect(r.eligibleUsers).toBe(1);
    expect(r.returnedUsers).toBe(0);
    expect(r.pendingUsers).toBe(1);
  });
});

describe("buildWeeklyLoop", () => {
  // 2026-06-15 is a Monday, so the current week starts that day and the
  // previous week starts 2026-06-08.
  it("buckets weekly volumes onto Mondays and counts sessions, not reach", () => {
    const rows = [
      // Last week: u1 starts five sessions and completes three (2/5 would be
      // below the min-sample rate, so the fixture clears the threshold).
      ...event(["u1"], "sprint_started", "2026-06-09T09:00:00Z", { format: "sprint" }),
      ...event(["u1"], "sprint_started", "2026-06-09T15:00:00Z", { format: "sprint" }),
      ...event(["u1"], "sprint_started", "2026-06-10T09:00:00Z", { format: "sprint" }),
      ...event(["u1"], "sprint_started", "2026-06-10T15:00:00Z", { format: "sprint" }),
      ...event(["u1"], "sprint_started", "2026-06-11T09:00:00Z", { format: "sprint" }),
      ...event(["u1"], "debate_completed", "2026-06-10T09:20:00Z", { format: "sprint" }),
      ...event(["u1"], "debate_completed", "2026-06-10T15:20:00Z", { format: "sprint" }),
      ...event(["u1"], "debate_completed", "2026-06-11T09:20:00Z", { format: "sprint" }),
      // This week: u2 starts and completes; u1 returns (view only).
      ...event(["u2"], "full_debate_started", "2026-06-15T10:00:00Z", { format: "full" }),
      ...event(["u2"], "debate_completed", "2026-06-15T10:40:00Z", { format: "full" }),
      ...event(["u1"], "daily_viewed", "2026-06-16T08:00:00Z"),
    ];
    const weekly = buildWeeklyLoop(rows, NOW, 2);
    expect(weekly.map((w) => w.weekStart)).toEqual(["2026-06-08", "2026-06-15"]);

    const lastWeek = weekly[0];
    expect(lastWeek.activeUsers).toBe(1);
    expect(lastWeek.debateStarts).toBe(5);
    expect(lastWeek.debatingUsers).toBe(1);
    expect(lastWeek.debatesCompleted).toBe(3);
    expect(lastWeek.completionRate).toBe(0.6); // 5 starts ≥ min sample
    expect(lastWeek.returningUsers).toBe(0); // u1's first-ever activity is this week

    const thisWeek = weekly[1];
    expect(thisWeek.activeUsers).toBe(2);
    expect(thisWeek.debateStarts).toBe(1);
    expect(thisWeek.debatesCompleted).toBe(1);
    expect(thisWeek.completionRate).toBeNull(); // 1 start < min sample
    expect(thisWeek.returningUsers).toBe(1); // u1's first activity was last week
  });

  it("counts repairs with the successful-completion rule and returns users from before the window", () => {
    const rows = [
      // u1 first seen long before the reported window — still "returning".
      ...event(["u1"], "daily_viewed", "2026-01-05T09:00:00Z"),
      // This week: u1 repairs (success), u2's legacy retry is NOT a repair.
      ...event(["u1"], "repair_demonstrated", "2026-06-15T11:00:00Z", { debate_id: "d1" }),
      ...event(["u2"], "repair_completed", "2026-06-16T11:00:00Z", { reason: "retry", debate_id: "d2" }),
    ];
    const weekly = buildWeeklyLoop(rows, NOW, 1);
    expect(weekly).toHaveLength(1);
    expect(weekly[0].weekStart).toBe("2026-06-15");
    expect(weekly[0].repairsDemonstrated).toBe(1);
    expect(weekly[0].repairUsers).toBe(1);
    expect(weekly[0].activeUsers).toBe(2);
    expect(weekly[0].returningUsers).toBe(1);
  });

  it("ignores events outside the reported weeks without losing them for the returning check", () => {
    const rows = [
      ...event(["u1"], "daily_viewed", "2020-01-06T09:00:00Z"), // years before the window
      ...event(["u1"], "daily_viewed", "2026-06-15T09:00:00Z"),
    ];
    const weekly = buildWeeklyLoop(rows, NOW, 2);
    expect(weekly[0].activeUsers).toBe(0);
    expect(weekly[1].activeUsers).toBe(1);
    expect(weekly[1].returningUsers).toBe(1);
  });
});
