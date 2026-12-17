// Product funnel report — computed from product_events (migration 004).
//
// User-level funnel math over the allowlisted, no-free-text events. Every rate
// is honest about its sample: below MIN_SAMPLE users a rate is null with an
// explicit "not yet measurable" note rather than a misleading small-n number.
// Pure — the API route loads rows, this module does the math.

import {
  collapseRepairAttempts,
  hasOpportunity,
  NOT_CURRENTLY_MEASURABLE_KINDS,
  weaknessKindsFor,
  type DebateWeaknessRow,
  type RepairRetestAnalyticsRow,
  type RepairRow,
} from "./repairEffectiveness";
import type { RepairKind } from "./argumentRepair";
import { compareIsoAsc } from "./isoTimestamp";

export interface FunnelEventRow {
  user_id: string;
  name: string;
  format: string | null;
  reason: string | null;
  created_at: string;
  /** Bounded flow identifier (debate UUID); null on legacy/pre-migration rows. */
  debate_id: string | null;
}

export interface FunnelRate {
  numerator: number;
  denominator: number;
  /** null when the denominator is below the minimum sample threshold. */
  rate: number | null;
  sample: number;
  note: string | null;
}

/**
 * Session-level conversion: the same funnel steps counted per DEBATE rather
 * than per user. A user who starts 10 sprints and completes 1 contributes 10%
 * here, not 100%. Only events carrying a debate_id participate — legacy rows
 * without one are excluded and the coverage is reported, not hidden.
 */
export interface SessionFunnel {
  /** Debate sessions seen in the window (distinct debate_ids on funnel events). */
  debates: number;
  /** Share of funnel events that carry a session id (coverage honesty). */
  coverage: number | null;
  sprintCompletion: FunnelRate;
  fullCompletion: FunnelRate;
  /** all started sessions → completed sessions (format-agnostic top line) */
  debateCompletion: FunnelRate;
  repairStart: FunnelRate;
  repairAttempt: FunnelRate;
  repairDemonstration: FunnelRate;
  /** Legacy alias for repairDemonstration. */
  repairCompletion: FunnelRate;
  retestStart: FunnelRate;
  retestCompletion: FunnelRate;
  retestSkillDemonstrated: FunnelRate;
  fullAnalysisOpen: FunnelRate;
  note: string | null;
}

export interface ReturnRate {
  eligibleUsers: number;
  returnedUsers: number;
  pendingUsers: number;
  rate: number | null;
  note: string | null;
}

export interface FunnelReport {
  generatedAt: string;
  windowDays: number;
  eventsAnalysed: number;
  usersAnalysed: number;
  dailyViewed: number;
  /** daily_viewed → sprint/full debate started */
  startRate: FunnelRate;
  /** sprint_started → sprint debate_completed */
  sprintCompletion: FunnelRate;
  /** full_debate_started → full debate_completed */
  fullCompletion: FunnelRate;
  /** any debate_started → debate_completed (format-agnostic top line) */
  debateCompletion: FunnelRate;
  /** debate_completed → repair_started (client CTA click) */
  repairStart: FunnelRate;
  /** repair_started → persisted repair attempt */
  repairAttempt: FunnelRate;
  /** repair attempt → prompted repair demonstration */
  repairDemonstration: FunnelRate;
  /** Legacy alias for repairDemonstration. */
  repairCompletion: FunnelRate;
  /** prompted repair demonstration → deliberate retest debate started */
  retestStart: FunnelRate;
  /** deliberate retest started → later debate produced an observable target reading */
  retestCompletion: FunnelRate;
  /** observable retest → existing deterministic rule demonstrated the target skill */
  retestSkillDemonstrated: FunnelRate;
  /** debate_completed → full_analysis_opened */
  fullAnalysisOpen: FunnelRate;
  /** debate starts where the user chose "Challenge me" */
  challengeMe: FunnelRate;
  challengeMeReasons: Array<{ reason: string; count: number }>;
  /** friend challenges created vs accepted */
  friendChallenges: {
    createdEvents: number;
    createdUsers: number;
    acceptedEvents: number;
    acceptedUsers: number;
    acceptRate: FunnelRate;
  };
  d1Return: ReturnRate;
  d7Return: ReturnRate;
  d30Return: ReturnRate;
  /** Session-level (per-debate) completion for the same funnel steps. */
  sessions: SessionFunnel;
  /** Median hours from first view to first completed debate. */
  timeToFirstValue: TimeToFirstValue;
  /** Median minutes per debate session, start → completion. */
  completionTime: CompletionTime;
  /** Observational D1-return comparison: repairers vs non-repairers. */
  repairRetention: RepairRetainComparison;
  /** Weekly first-activity cohorts with D1/D7/D30 retention. */
  weeklyCohorts: WeeklyCohort[];
}

export const FUNNEL_MIN_SAMPLE = 5;
export const FUNNEL_DEFAULT_WINDOW_DAYS = 90;

/**
 * Bounded fetch helper: request one row past the limit; `truncated` is true
 * exactly when more data exists than was loaded. Reports must surface this —
 * a precise-looking rate from silently incomplete data is dishonest.
 */
export function takeBounded<T>(rows: T[], limit: number): { rows: T[]; truncated: boolean } {
  if (rows.length <= limit) return { rows, truncated: false };
  return { rows: rows.slice(0, limit), truncated: true };
}

export interface SourceLoad {
  loaded: number;
  limit: number;
  truncated: boolean;
}

export interface DataCompleteness {
  events: SourceLoad;
  repairs: SourceLoad;
  retests: SourceLoad;
  debates: SourceLoad;
  note: string | null;
}

/** Human note naming which metrics a truncated source can distort. */
export function completenessNote(meta: DataCompleteness): string | null {
  const bits: string[] = [];
  if (meta.events.truncated) {
    bits.push(
      `event rows capped at ${meta.events.limit} — every funnel rate below may undercount; treat directions as provisional`,
    );
  }
  if (meta.repairs.truncated) {
    bits.push(
      `repair-attempt rows capped at ${meta.repairs.limit} — repair effectiveness covers only episodes represented in the newest attempts`,
    );
  }
  if (meta.retests.truncated) {
    bits.push(
      `repair-retest rows capped at ${meta.retests.limit} — deliberate retest timing and recurrence may be incomplete`,
    );
  }
  if (meta.debates.truncated) {
    bits.push(
      `debate graphs capped at ${meta.debates.limit} — weakness recurrence is measured on a subset`,
    );
  }
  return bits.length ? bits.join(" ") : null;
}

function dayOf(iso: string | Date): string {
  // timestamptz is a string over Neon's HTTP driver but a JS Date over the
  // plain postgresql:// (node-postgres) transport. Both are supported DB URLs;
  // handle each so the analytics surfaces cannot throw on a Date-valued row.
  if (iso instanceof Date) return Number.isNaN(iso.getTime()) ? "" : iso.toISOString().slice(0, 10);
  return typeof iso === "string" ? iso.slice(0, 10) : "";
}

/**
 * dayOf() returns "" for unreadable input, but addDays()/weekStartOf() call
 * toISOString() on it and throw "Invalid time value". Drop such a row rather
 * than guess a day or stamp "now" — the same rule the DB and corpus readers
 * use. Round-trip validation also rejects non-existent days (2026-02-30)
 * that Date.parse silently rolls into the next month.
 */
function readableDayKey(iso: string | Date): string | null {
  const day = dayOf(iso);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const ms = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day ? day : null;
}

function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function rate(numerator: number, denominator: number, minSample: number): FunnelRate {
  const measurable = denominator >= minSample;
  return {
    numerator,
    denominator,
    rate: measurable ? +(numerator / denominator).toFixed(3) : null,
    sample: denominator,
    note: measurable
      ? null
      : `not yet measurable — ${denominator} user${denominator === 1 ? "" : "s"} (need ${minSample})`,
  };
}

function distinctUsers(rows: FunnelEventRow[]): Set<string> {
  return new Set(rows.map((r) => r.user_id));
}

/**
 * Return rate for day N after a user's first activity: of the users whose
 * first event was at least N days before `now` (eligible), how many had any
 * event exactly N calendar days later? Users without the full window are
 * counted as pending, never as churned.
 */
export function returnRate(
  rows: FunnelEventRow[],
  nDays: number,
  now: string,
  minSample: number = FUNNEL_MIN_SAMPLE,
): ReturnRate {
  const firstDay = new Map<string, string>();
  for (const row of rows) {
    const day = readableDayKey(row.created_at);
    if (day === null) continue;
    const existing = firstDay.get(row.user_id);
    if (!existing || day < existing) firstDay.set(row.user_id, day);
  }
  const eventDays = new Map<string, Set<string>>();
  for (const row of rows) {
    const day = readableDayKey(row.created_at);
    if (day === null) continue;
    const days = eventDays.get(row.user_id) ?? new Set<string>();
    days.add(day);
    eventDays.set(row.user_id, days);
  }
  const today = dayOf(now);
  let eligible = 0;
  let returned = 0;
  let pending = 0;
  for (const [userId, first] of firstDay) {
    const target = addDays(first, nDays);
    const daysSinceFirst = Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86_400_000);
    if (daysSinceFirst < nDays) {
      pending += 1;
      continue;
    }
    eligible += 1;
    if ((eventDays.get(userId) ?? new Set()).has(target)) returned += 1;
  }
  const measurable = eligible >= minSample;
  return {
    eligibleUsers: eligible,
    returnedUsers: returned,
    pendingUsers: pending,
    rate: measurable ? +(returned / eligible).toFixed(3) : null,
    note: measurable
      ? null
      : `not yet measurable — ${eligible} eligible user${eligible === 1 ? "" : "s"} (need ${minSample}); ${pending} still inside the ${nDays}-day window`,
  };
}

const DEBATE_STARTS = new Set(["sprint_started", "full_debate_started", "solo_debate_started", "debate_started"]);

/**
 * Historical compatibility: before repair-success semantics were tightened,
 * failed retries were emitted as repair_completed with reason="retry".
 * Treat only successful/legacy completion rows as genuine completion.
 */
export function isSuccessfulRepairCompletion(row: FunnelEventRow): boolean {
  return row.name === "repair_demonstrated" || (row.name === "repair_completed" && row.reason !== "retry");
}

/** New repair_attempted plus legacy completion rows, which necessarily imply an attempt. */
export function isRepairAttempt(row: FunnelEventRow): boolean {
  return row.name === "repair_attempted" || row.name === "repair_completed";
}

// ── Deeper product validation metrics ───────────────────────────────────────

export interface TimeToFirstValue {
  /** Median hours from first daily_viewed to first debate_completed. */
  medianHours: number | null;
  users: number;
  note: string | null;
}

/** Time-to-first-value: how long until a new user finishes their first debate? */
export function timeToFirstValue(rows: FunnelEventRow[], minSample = FUNNEL_MIN_SAMPLE): TimeToFirstValue {
  const firstViewed = new Map<string, number>();
  const firstCompleted = new Map<string, number>();
  for (const r of rows) {
    const t = Date.parse(r.created_at);
    if (r.name === "daily_viewed") {
      const existing = firstViewed.get(r.user_id);
      if (existing === undefined || t < existing) firstViewed.set(r.user_id, t);
    }
    if (r.name === "debate_completed") {
      const existing = firstCompleted.get(r.user_id);
      if (existing === undefined || t < existing) firstCompleted.set(r.user_id, t);
    }
  }
  const hours: number[] = [];
  for (const [userId, viewed] of firstViewed) {
    const completed = firstCompleted.get(userId);
    if (completed !== undefined && completed >= viewed) {
      hours.push((completed - viewed) / 3_600_000);
    }
  }
  hours.sort((a, b) => a - b);
  const measurable = hours.length >= minSample;
  return {
    medianHours: measurable ? +median(hours).toFixed(1) : null,
    users: hours.length,
    note: measurable
      ? null
      : `not yet measurable — ${hours.length} user${hours.length === 1 ? "" : "s"} finished a first debate (need ${minSample})`,
  };
}

export interface CompletionTime {
  /** Median minutes from debate start to completion, per session. */
  medianMinutes: number | null;
  sessions: number;
  note: string | null;
}

/** Proper median: mean of the two middle values for even-length samples. */
function median(sortedAsc: number[]): number {
  const mid = Math.floor(sortedAsc.length / 2);
  return sortedAsc.length % 2 === 1
    ? sortedAsc[mid]
    : (sortedAsc[mid - 1] + sortedAsc[mid]) / 2;
}

/** Per-session completion time (needs session-tagged events, migration 005). */
export function completionTime(rows: FunnelEventRow[], minSample = FUNNEL_MIN_SAMPLE): CompletionTime {
  const starts = new Map<string, number>();
  const completions = new Map<string, number>();
  for (const r of rows) {
    if (!r.debate_id) continue;
    const t = Date.parse(r.created_at);
    if (DEBATE_STARTS.has(r.name)) {
      const existing = starts.get(r.debate_id);
      if (existing === undefined || t < existing) starts.set(r.debate_id, t);
    }
    if (r.name === "debate_completed") {
      const existing = completions.get(r.debate_id);
      if (existing === undefined || t < existing) completions.set(r.debate_id, t);
    }
  }
  const minutes: number[] = [];
  for (const [debateId, start] of starts) {
    const completed = completions.get(debateId);
    if (completed !== undefined && completed >= start) minutes.push((completed - start) / 60_000);
  }
  minutes.sort((a, b) => a - b);
  const measurable = minutes.length >= minSample;
  return {
    medianMinutes: measurable ? +median(minutes).toFixed(1) : null,
    sessions: minutes.length,
    note: measurable
      ? null
      : `not yet measurable — ${minutes.length} completed session${minutes.length === 1 ? "" : "s"} with session ids (need ${minSample})`,
  };
}

export interface GroupReturn {
  users: number;
  returned: number;
  rate: number | null;
}

export interface RepairRetainComparison {
  repairers: GroupReturn;
  nonRepairers: GroupReturn;
  note: string;
}

/**
 * Do users who complete a repair come back more? Strictly OBSERVATIONAL:
 * repairers differ from non-repairers in many ways, so this is a retention
 * association, never evidence that repair causes retention.
 */
export function repairRetentionComparison(rows: FunnelEventRow[], now: string, minSample = FUNNEL_MIN_SAMPLE): RepairRetainComparison {
  const today = dayOf(now);
  const completedUsers = new Set(rows.filter((r) => r.name === "debate_completed").map((r) => r.user_id));
  const repairers = new Set(rows.filter(isSuccessfulRepairCompletion).map((r) => r.user_id));
  const eventDays = new Map<string, Set<string>>();
  const firstCompleted = new Map<string, string>();
  for (const r of rows) {
    const day = readableDayKey(r.created_at);
    if (day === null) continue;
    const days = eventDays.get(r.user_id) ?? new Set<string>();
    days.add(day);
    eventDays.set(r.user_id, days);
    if (r.name === "debate_completed") {
      const existing = firstCompleted.get(r.user_id);
      if (!existing || day < existing) firstCompleted.set(r.user_id, day);
    }
  }
  const groupRate = (users: Set<string>): GroupReturn => {
    let eligible = 0;
    let returned = 0;
    for (const userId of users) {
      const first = firstCompleted.get(userId);
      if (!first) continue;
      if (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`) < 86_400_000) continue; // no full D1 window
      eligible += 1;
      if ((eventDays.get(userId) ?? new Set()).has(addDays(first, 1))) returned += 1;
    }
    return { users: eligible, returned, rate: eligible >= minSample ? +(returned / eligible).toFixed(3) : null };
  };
  const nonRepairers = new Set([...completedUsers].filter((u) => !repairers.has(u)));
  return {
    repairers: groupRate(repairers),
    nonRepairers: groupRate(nonRepairers),
    note: "Observational only — repairers may simply be more engaged users. This is not evidence that repair causes retention.",
  };
}

export interface WeeklyCohort {
  weekStart: string;
  users: number;
  eligibleD1: number;
  returnedD1: number;
  eligibleD7: number;
  returnedD7: number;
  eligibleD30: number;
  returnedD30: number;
}

/** Weekly first-activity cohorts with D1/D7/D30 retention (counts, honest pending). */
export function buildWeeklyCohorts(rows: FunnelEventRow[], now: string, weeks = 8): WeeklyCohort[] {
  const today = dayOf(now);
  const firstDay = new Map<string, string>();
  const eventDays = new Map<string, Set<string>>();
  for (const r of rows) {
    const day = readableDayKey(r.created_at);
    if (day === null) continue;
    const existing = firstDay.get(r.user_id);
    if (!existing || day < existing) firstDay.set(r.user_id, day);
    const days = eventDays.get(r.user_id) ?? new Set<string>();
    days.add(day);
    eventDays.set(r.user_id, days);
  }
  const weekStartOf = (day: string): string => {
    const d = new Date(`${day}T00:00:00Z`);
    const dow = d.getUTCDay(); // 0 = Sunday; weeks start Monday
    const shift = (dow + 6) % 7;
    d.setUTCDate(d.getUTCDate() - shift);
    return d.toISOString().slice(0, 10);
  };
  const byWeek = new Map<string, Set<string>>();
  for (const [userId, first] of firstDay) {
    const week = weekStartOf(first);
    const set = byWeek.get(week) ?? new Set<string>();
    set.add(userId);
    byWeek.set(week, set);
  }
  const start = weekStartOf(today);
  const out: WeeklyCohort[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const weekStart = addDays(start, -7 * i);
    const users = byWeek.get(weekStart) ?? new Set<string>();
    const bucket = { eligibleD1: 0, returnedD1: 0, eligibleD7: 0, returnedD7: 0, eligibleD30: 0, returnedD30: 0 };
    for (const userId of users) {
      const first = firstDay.get(userId)!;
      const days = eventDays.get(userId) ?? new Set<string>();
      const since = Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86_400_000);
      if (since >= 1) {
        bucket.eligibleD1 += 1;
        if (days.has(addDays(first, 1))) bucket.returnedD1 += 1;
      }
      if (since >= 7) {
        bucket.eligibleD7 += 1;
        if (days.has(addDays(first, 7))) bucket.returnedD7 += 1;
      }
      if (since >= 30) {
        bucket.eligibleD30 += 1;
        if (days.has(addDays(first, 30))) bucket.returnedD30 += 1;
      }
    }
    out.push({ weekStart, users: users.size, ...bucket });
  }
  return out;
}

/**
 * Weekly loop volumes — the raw per-week counts behind the roadmap's
 * "Prove the loop" scorecard. Deliberately counts, not conversion rates:
 * at the sizes this product has, rates hide behind the minimum-sample rule
 * while the volumes themselves still show whether the loop is used.
 *
 * - `debateStarts` counts start events (sprint_started, full_debate_started,
 *   solo_debate_started, debate_started), so a user starting twice counts
 *   twice — it is session volume, not reach.
 * - `repairsDemonstrated` uses the same successful-completion rule as the
 *   funnel (legacy `repair_completed` retries excluded).
 * - `returningUsers` counts users active this week whose first-ever activity
 *   was before this week — the loop's week-over-week pull.
 * - The newest row is the current, unfinished week and is reported like the
 *   others; read it knowing the week has not finished.
 */
export interface WeeklyLoopRow {
  weekStart: string;
  activeUsers: number;
  debatingUsers: number;
  debateStarts: number;
  debatesCompleted: number;
  /** debatesCompleted / debateStarts; null below FUNNEL_MIN_SAMPLE starts. */
  completionRate: number | null;
  repairsDemonstrated: number;
  repairUsers: number;
  returningUsers: number;
}

export function buildWeeklyLoop(rows: FunnelEventRow[], now: string, weeks = 8): WeeklyLoopRow[] {
  const today = dayOf(now);
  const weekStartOf = (day: string): string => {
    const d = new Date(`${day}T00:00:00Z`);
    const dow = d.getUTCDay(); // 0 = Sunday; weeks start Monday
    d.setUTCDate(d.getUTCDate() - ((dow + 6) % 7));
    return d.toISOString().slice(0, 10);
  };
  const currentWeek = weekStartOf(today);

  // First-ever activity per user, over ALL rows — a user whose first event
  // predates the reported window still counts as returning when they show up
  // again inside it.
  const firstSeen = new Map<string, string>();
  for (const r of rows) {
    const day = readableDayKey(r.created_at);
    if (day === null) continue;
    const existing = firstSeen.get(r.user_id);
    if (!existing || day < existing) firstSeen.set(r.user_id, day);
  }

  interface Bucket {
    users: Set<string>;
    debaters: Set<string>;
    repairers: Set<string>;
    starts: number;
    completions: number;
    repairs: number;
  }
  const buckets = new Map<string, Bucket>();
  for (let i = weeks - 1; i >= 0; i--) {
    buckets.set(addDays(currentWeek, -7 * i), { users: new Set(), debaters: new Set(), repairers: new Set(), starts: 0, completions: 0, repairs: 0 });
  }

  for (const r of rows) {
    const day = readableDayKey(r.created_at);
    if (day === null) continue;
    const bucket = buckets.get(weekStartOf(day));
    if (!bucket) continue;
    bucket.users.add(r.user_id);
    if (DEBATE_STARTS.has(r.name)) {
      bucket.starts += 1;
      bucket.debaters.add(r.user_id);
    }
    if (r.name === "debate_completed") bucket.completions += 1;
    if (isSuccessfulRepairCompletion(r)) {
      bucket.repairs += 1;
      bucket.repairers.add(r.user_id);
    }
  }

  const out: WeeklyLoopRow[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const weekStart = addDays(currentWeek, -7 * i);
    const b = buckets.get(weekStart)!;
    let returning = 0;
    for (const userId of b.users) {
      const first = firstSeen.get(userId);
      if (first !== undefined && first < weekStart) returning += 1;
    }
    out.push({
      weekStart,
      activeUsers: b.users.size,
      debatingUsers: b.debaters.size,
      debateStarts: b.starts,
      debatesCompleted: b.completions,
      completionRate: b.starts >= FUNNEL_MIN_SAMPLE ? +(b.completions / b.starts).toFixed(3) : null,
      repairsDemonstrated: b.repairs,
      repairUsers: b.repairers.size,
      returningUsers: returning,
    });
  }
  return out;
}

/**
 * Session-level (per-debate) funnel from events that carry a debate_id.
 * A debate session counts as "completed" when its id appears on a
 * debate_completed event, etc. Legacy rows without an id are excluded from
 * the rates and reported as coverage, never silently mixed in.
 */
export function buildSessionFunnel(
  rows: FunnelEventRow[],
  opts: { minSample?: number } = {},
): SessionFunnel {
  const minSample = opts.minSample ?? FUNNEL_MIN_SAMPLE;
  const sessionRows = rows.filter((r) => typeof r.debate_id === "string" && r.debate_id.length > 0);
  const bySession = (name: string): Set<string> => {
    const m = new Set<string>();
    for (const r of sessionRows) {
      if (r.name === name) m.add(r.debate_id!);
    }
    return m;
  };

  const startedSessions = new Map<string, string>(); // debate_id -> format
  for (const r of sessionRows) {
    if (
      r.name === "sprint_started" ||
      r.name === "full_debate_started" ||
      r.name === "solo_debate_started"
    ) {
      // Non-sprint formats (flash, cross-examination, socratic) roll up into the
      // "full" completion bucket; their exact format value stays on the row.
      startedSessions.set(r.debate_id!, r.format === "sprint" ? "sprint" : "full");
    }
  }
  const completedSessions = new Set(bySession("debate_completed").keys());
  const repairStartedSessions = new Set(bySession("repair_started").keys());
  const repairAttemptedSessions = new Set(
    sessionRows.filter(isRepairAttempt).map((r) => r.debate_id!),
  );
  const repairCompletedSessions = new Set(
    sessionRows.filter(isSuccessfulRepairCompletion).map((r) => r.debate_id!),
  );
  const retestStartedSessions = new Set(bySession("retest_started").keys());
  const retestCompletedSessions = new Set(bySession("retest_completed").keys());
  const retestDemonstratedSessions = new Set(bySession("retest_skill_demonstrated").keys());
  const analysisOpenSessions = new Set(bySession("full_analysis_opened").keys());

  const sprintIds = [...startedSessions.entries()].filter(([, f]) => f === "sprint").map(([id]) => id);
  const fullIds = [...startedSessions.entries()].filter(([, f]) => f === "full").map(([id]) => id);

  const debates = startedSessions.size;
  const funnelEventCount = sessionRows.filter((r) =>
    DEBATE_STARTS.has(r.name) ||
    r.name === "debate_completed" ||
    r.name === "repair_started" ||
    r.name === "repair_attempted" ||
    r.name === "repair_demonstrated" ||
    r.name === "repair_completed" ||
    r.name === "retest_started" ||
    r.name === "retest_completed" ||
    r.name === "retest_skill_demonstrated" ||
    r.name === "full_analysis_opened",
  ).length;
  const totalFunnelish = rows.filter((r) =>
    DEBATE_STARTS.has(r.name) ||
    r.name === "debate_completed" ||
    r.name === "repair_started" ||
    r.name === "repair_attempted" ||
    r.name === "repair_demonstrated" ||
    r.name === "repair_completed" ||
    r.name === "retest_started" ||
    r.name === "retest_completed" ||
    r.name === "retest_skill_demonstrated" ||
    r.name === "full_analysis_opened",
  ).length;
  const coverage = totalFunnelish ? +(funnelEventCount / totalFunnelish).toFixed(3) : null;

  const s = rate(sprintIds.filter((id) => completedSessions.has(id)).length, sprintIds.length, minSample);
  const f = rate(fullIds.filter((id) => completedSessions.has(id)).length, fullIds.length, minSample);
  const allStartedIds = [...startedSessions.keys()];
  const d = rate(allStartedIds.filter((id) => completedSessions.has(id)).length, allStartedIds.length, minSample);
  const rs = rate([...completedSessions].filter((id) => repairStartedSessions.has(id)).length, completedSessions.size, minSample);
  const ra = rate([...repairStartedSessions].filter((id) => repairAttemptedSessions.has(id)).length, repairStartedSessions.size, minSample);
  const rd = rate([...repairAttemptedSessions].filter((id) => repairCompletedSessions.has(id)).length, repairAttemptedSessions.size, minSample);
  // A retest is deliberately a NEW debate, so its debate_id differs from the
  // repaired debate's id. Session conversion compares stage counts here rather
  // than intersecting incompatible session identifiers.
  const rts = rate(retestStartedSessions.size, repairCompletedSessions.size, minSample);
  const rtc = rate([...retestStartedSessions].filter((id) => retestCompletedSessions.has(id)).length, retestStartedSessions.size, minSample);
  const rtd = rate([...retestCompletedSessions].filter((id) => retestDemonstratedSessions.has(id)).length, retestCompletedSessions.size, minSample);
  const ao = rate([...completedSessions].filter((id) => analysisOpenSessions.has(id)).length, completedSessions.size, minSample);

  const note =
    coverage === null
      ? "no funnel events yet"
      : coverage < 1
        ? `${Math.round((1 - coverage) * 100)}% of funnel events predate session ids (migration 005) and are counted in user conversion only`
        : null;

  return {
    debates,
    coverage,
    sprintCompletion: s,
    fullCompletion: f,
    debateCompletion: d,
    repairStart: rs,
    repairAttempt: ra,
    repairDemonstration: rd,
    repairCompletion: rd,
    retestStart: rts,
    retestCompletion: rtc,
    retestSkillDemonstrated: rtd,
    fullAnalysisOpen: ao,
    note,
  };
}

/** Build the full funnel report from raw event rows. */
export function buildFunnelReport(
  rows: FunnelEventRow[],
  opts: { now?: string; windowDays?: number; minSample?: number } = {},
): FunnelReport {
  const windowDays = opts.windowDays ?? FUNNEL_DEFAULT_WINDOW_DAYS;
  const minSample = opts.minSample ?? FUNNEL_MIN_SAMPLE;
  const now = opts.now ?? new Date().toISOString();
  const cutoff = Date.parse(now) - windowDays * 86_400_000;
  const inWindow = rows.filter((r) => Date.parse(r.created_at) >= cutoff);
  const sessions = buildSessionFunnel(inWindow, { minSample });

  const byName = (names: string[]) => inWindow.filter((r) => names.includes(r.name));
  const viewed = byName(["daily_viewed"]);
  const started = byName([...DEBATE_STARTS]);
  const sprints = byName(["sprint_started"]);
  const fulls = byName(["full_debate_started"]);
  const completed = byName(["debate_completed"]);
  const sprintCompleted = completed.filter((r) => r.format === "sprint");
  const fullCompleted = completed.filter((r) => r.format === "full");
  const repairStarted = byName(["repair_started"]);
  const repairAttempted = inWindow.filter(isRepairAttempt);
  const repairCompleted = inWindow.filter(isSuccessfulRepairCompletion);
  const retestStarted = byName(["retest_started"]);
  const retestCompleted = byName(["retest_completed"]);
  const retestDemonstrated = byName(["retest_skill_demonstrated"]);
  const analysisOpened = byName(["full_analysis_opened"]);
  const challengeMe = byName(["challenge_me_selected"]);
  const challengeCreated = byName(["challenge_link_created"]);
  const challengeAccepted = byName(["challenge_link_accepted"]);

  const reasonCounts = new Map<string, number>();
  for (const row of challengeMe) {
    const reason = row.reason ?? "unknown";
    reasonCounts.set(reason, (reasonCounts.get(reason) ?? 0) + 1);
  }

  return {
    generatedAt: now,
    windowDays,
    eventsAnalysed: inWindow.length,
    usersAnalysed: distinctUsers(inWindow).size,
    dailyViewed: distinctUsers(viewed).size,
    startRate: rate(distinctUsers(started).size, distinctUsers(viewed).size, minSample),
    sprintCompletion: rate(distinctUsers(sprintCompleted).size, distinctUsers(sprints).size, minSample),
    fullCompletion: rate(distinctUsers(fullCompleted).size, distinctUsers(fulls).size, minSample),
    debateCompletion: rate(distinctUsers(completed).size, distinctUsers(started).size, minSample),
    repairStart: rate(distinctUsers(repairStarted).size, distinctUsers(completed).size, minSample),
    repairAttempt: rate(distinctUsers(repairAttempted).size, distinctUsers(repairStarted).size, minSample),
    repairDemonstration: rate(distinctUsers(repairCompleted).size, distinctUsers(repairAttempted).size, minSample),
    repairCompletion: rate(distinctUsers(repairCompleted).size, distinctUsers(repairAttempted).size, minSample),
    retestStart: rate(distinctUsers(retestStarted).size, distinctUsers(repairCompleted).size, minSample),
    retestCompletion: rate(distinctUsers(retestCompleted).size, distinctUsers(retestStarted).size, minSample),
    retestSkillDemonstrated: rate(distinctUsers(retestDemonstrated).size, distinctUsers(retestCompleted).size, minSample),
    fullAnalysisOpen: rate(distinctUsers(analysisOpened).size, distinctUsers(completed).size, minSample),
    challengeMe: rate(distinctUsers(challengeMe).size, distinctUsers(started).size, minSample),
    challengeMeReasons: [...reasonCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([reason, count]) => ({ reason, count })),
    friendChallenges: {
      createdEvents: challengeCreated.length,
      createdUsers: distinctUsers(challengeCreated).size,
      acceptedEvents: challengeAccepted.length,
      acceptedUsers: distinctUsers(challengeAccepted).size,
      acceptRate: rate(
        distinctUsers(challengeAccepted).size,
        distinctUsers(challengeCreated).size,
        minSample,
      ),
    },
    d1Return: returnRate(inWindow, 1, now, minSample),
    d7Return: returnRate(inWindow, 7, now, minSample),
    d30Return: returnRate(inWindow, 30, now, minSample),
    sessions,
    timeToFirstValue: timeToFirstValue(inWindow, minSample),
    completionTime: completionTime(inWindow, minSample),
    repairRetention: repairRetentionComparison(inWindow, now, minSample),
    weeklyCohorts: buildWeeklyCohorts(inWindow, now),
  };
}

// --- Training-loop outcome funnel --------------------------------------------
// One joined view over the full longitudinal chain:
//
//   weakness detected → repair offered → first successful rewrite → explicit
//   repair_retests assignment → recurrence / no recurrence → later retention
//
// Strictly OBSERVATIONAL (same honesty rule as repairRetentionComparison):
// users who repair differ from those who don't, so every number here is an
// association with explicit denominators, sample sizes and missing-data
// counts — never evidence that a repair caused a change.

export const REPAIR_OUTCOME_MIN_SAMPLE = 5;

export interface RepairOutcomeRow {
  userId: string;
  debateId: string;
  targetKind: RepairKind;
  createdAt: string;
  /** A repair_started event exists for the same user+debate at/before completion. */
  accepted: boolean;
  /**
   * False when this repair kind has no deterministic weakness detector
   * (clarity today): its "recurrence" readings are structural defaults, so
   * the row is counted but excluded from every recurrence rate.
   */
  measurable: boolean;
  /** Whole days from first successful repair to the explicit durable retest. */
  daysToRetest: number | null;
  firstRetestDebateId: string | null;
  /** Whether the repaired weakness kinds recurred in the first retest. */
  firstRetestRecurred: boolean | null;
  /**
   * Chronological per-retest recurrence flags over every ELIGIBLE later
   * debate (the exposure base). length === eligibleRetests.
   */
  retestRecurrences: boolean[];
  /** 1-based index of the first recurring eligible retest; null = none observed. */
  firstRecurrenceAtRetest: number | null;
  /** Whole days from repair to the first recurring eligible retest; null = none. */
  daysToFirstRecurrence: number | null;
  /** Recurrences among eligible retests AFTER the first (density numerator). */
  recurrencesAfterFirst: number;
  /** Eligible retests after the first (density denominator); 0 until a 2nd exists. */
  retestsAfterFirst: number;
  /** Recurrence within the first 3 eligible retests; null while exposure < 3. */
  recurredWithinFirstThree: boolean | null;
  /** Eligible later debates (the retest denominator for this repair). */
  eligibleRetests: number;
  /** True when a durable assignment was created for this repair (prompted). */
  hasAssignment: boolean;
  /** Eligible ordinary later debates (no deliberate assignment at all). */
  incidentalExposure: number;
  /**
   * Recurrence in the first incidental exposure, or null when there is no
   * incidental exposure to read (or the repair kind has no deterministic
   * detector — `NOT_CURRENTLY_MEASURABLE_KINDS`, currently empty). Prompted
   * rows stay null: a deliberate retest is measured through
   * firstRetestRecurred instead.
   */
  incidentalRecurred: boolean | null;
  /** Days to the first incidental eligible debate; null when none/measurable. */
  incidentalDaysToFirstEligible: number | null;
}

export interface RepairOutcomeFunnel {
  /** Raw persisted rewrite submissions. */
  attempts: number;
  /** Distinct successful (user, debate, target-kind) repair episodes. */
  repairs: number;
  /** Episodes that never crossed the repair threshold; excluded from effectiveness/retest outcomes. */
  failedOnlyRepairs: number;
  /** Raw attempts beyond the first within an episode. */
  retryAttemptsCollapsed: number;
  /** Repairs with a matching repair_started event (acceptance proxy). */
  acceptance: FunnelRate;
  /** repair_started events without a debate_id that cannot be matched. */
  unmatchedStarts: number;
  /** Successful repairs with an explicit durable retest assignment. */
  retestsObserved: number;
  /** Successful repairs with no explicit durable retest yet. */
  retestsPending: number;
  medianDaysToRetest: number | null;
  /** PRIMARY outcome: first-retest recurrence among observed retests. */
  firstRetestRecurrence: FunnelRate;
  /**
   * Opportunity-adjusted density: recurrences among eligible retests AFTER
   * the first, divided by the number of those retests (pooled across repairs
   * with ≥2 eligible retests). Exposure-neutral: extra follow-up debates add
   * numerator AND denominator, so more retests never imply worse outcomes.
   */
  recurrencePerEligibleRetest: FunnelRate & { retestSlots: number };
  /**
   * Fixed-window recurrence: of the repairs with ≥3 eligible retests, how
   * many saw the weakness back within the first three. Repairs with less
   * exposure are counted, never guessed.
   */
  firstThreeExposure: FunnelRate & { belowWindow: number };
  /** Among repairs that recurred at some observed retest: median days to FIRST recurrence. */
  timeToFirstRecurrence: { medianDays: number | null; observedRepairs: number; censoredRepairs: number };
  /** Among the same repairs: median number of ELIGIBLE retests passed before recurrence. */
  opportunitiesBeforeRecurrence: { median: number | null };
  /** D1/D7/D30 return anchored at each user's first repair (not first activity). */
  postRepairReturn: { d1: ReturnRate; d7: ReturnRate; d30: ReturnRate };
  /**
   * Post-repair return split by which arm the user's FIRST repair ended in.
   * Observational: a user whose first repair got a deliberate assignment may
   * return more (or less) than one whose repair relied on incidental exposure,
   * but the assignment itself was the product of their engagement, not the
   * cause of it. Each arm is sample-gated identically to `postRepairReturn`.
   */
  postRepairReturnByArm: {
    prompted: { d1: ReturnRate; d7: ReturnRate; d30: ReturnRate };
    incidental: { d1: ReturnRate; d7: ReturnRate; d30: ReturnRate };
    note: string;
  };
  /**
   * Prompted vs incidental retest timing (observational, both arms sample-
   * gated separately). Prompted = the repair has an explicit durable
   * repair_retests assignment; incidental = successful repairs whose later
   * exposure came from ordinary debates. The recurrence comparison is only
   * meaningful when both arms are measurable, so the rate is null unless
   * each arm independently clears the sample floor — a one-armed number
   * would invite exactly the causal reading this report forbids.
   */
  retestTiming: {
    prompted: {
      repairs: number;
      measured: number;
      recurred: number;
      medianDaysToRetest: number | null;
      rate: number | null;
    };
    incidental: {
      repairs: number;
      measured: number;
      recurred: number;
      medianDaysToRetest: number | null;
      rate: number | null;
    };
    note: string;
  };
  note: string;
}

function weaknessPresent(kinds: Record<string, number>, wanted: string[]): boolean {
  return wanted.some((k) => (kinds[k] ?? 0) > 0);
}

/**
 * Return rate anchored at an arbitrary per-user date (e.g. first repair)
 * instead of first activity: of the anchors at least N days old (eligible),
 * how many users had any event exactly N calendar days later? Anchors too
 * recent are pending, never churned.
 */
export function returnRateAfterAnchor(
  rows: FunnelEventRow[],
  anchors: Map<string, string>,
  nDays: number,
  now: string,
  minSample: number = FUNNEL_MIN_SAMPLE,
): ReturnRate {
  const today = dayOf(now);
  const eventDays = new Map<string, Set<string>>();
  for (const row of rows) {
    const days = eventDays.get(row.user_id) ?? new Set<string>();
    days.add(dayOf(row.created_at));
    eventDays.set(row.user_id, days);
  }
  let eligible = 0;
  let returned = 0;
  let pending = 0;
  for (const [userId, anchor] of anchors) {
    const anchorDay = dayOf(anchor);
    const daysSinceAnchor = Math.floor(
      (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${anchorDay}T00:00:00Z`)) / 86_400_000,
    );
    if (daysSinceAnchor < nDays) {
      pending += 1;
      continue;
    }
    eligible += 1;
    if ((eventDays.get(userId) ?? new Set()).has(addDays(anchorDay, nDays))) returned += 1;
  }
  const measurable = eligible >= minSample;
  return {
    eligibleUsers: eligible,
    returnedUsers: returned,
    pendingUsers: pending,
    rate: measurable ? +(returned / eligible).toFixed(3) : null,
    note: measurable
      ? null
      : `not yet measurable — ${eligible} anchored user${eligible === 1 ? "" : "s"} (need ${minSample})`,
  };
}

function medianNumbers(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function buildRepairOutcomeRows(
  repairs: RepairRow[],
  debates: DebateWeaknessRow[],
  events: FunnelEventRow[],
  retests: RepairRetestAnalyticsRow[] = [],
): RepairOutcomeRow[] {
  const byUser = new Map<string, DebateWeaknessRow[]>();
  for (const d of debates) {
    // A debate with an unparseable completion time can't be placed before or
    // after a repair; counting it would fabricate recurrence exposure.
    if (!Number.isFinite(Date.parse(d.completedAt))) continue;
    const list = byUser.get(d.userId) ?? [];
    list.push(d);
    byUser.set(d.userId, list);
  }
  for (const list of byUser.values()) {
    list.sort((a, b) => compareIsoAsc(a.completedAt, b.completedAt));
  }
  const starts = events.filter((e) => e.name === "repair_started" && e.debate_id);
  const episodes = collapseRepairAttempts(repairs).filter(
    (episode) => episode.succeeded && episode.firstSuccessAt && episode.successfulRepairResultId,
  );
  const retestsByRepair = new Map<string, RepairRetestAnalyticsRow[]>();
  for (const retest of retests) {
    if (retest.observable !== true || !retest.completed_at) continue;
    if (!Number.isFinite(Date.parse(retest.completed_at))) continue;
    const list = retestsByRepair.get(retest.repair_result_id) ?? [];
    list.push(retest);
    retestsByRepair.set(retest.repair_result_id, list);
  }
  for (const list of retestsByRepair.values()) {
    list.sort((a, b) => compareIsoAsc(a.completed_at, b.completed_at));
  }
  // Every durable assignment (completed or still open) — the basis for the
  // prompted-vs-incidental arm split below. A pending assignment keeps the
  // repair out of the incidental arm rather than mislabelling it.
  const assignedRepairIds = new Set(retests.map((r) => r.repair_result_id));

  return episodes.map((repair) => {
    const kinds = weaknessKindsFor(repair.target_kind);
    const measurable = !NOT_CURRENTLY_MEASURABLE_KINDS.has(repair.target_kind);
    const repairedAtIso = repair.firstSuccessAt!;
    const repairedAt = Date.parse(repairedAtIso);
    const accepted = starts.some(
      (e) =>
        e.user_id === repair.user_id &&
        e.debate_id === repair.debate_id &&
        Date.parse(e.created_at) <= repairedAt,
    );
    const deliberate = retestsByRepair.get(repair.successfulRepairResultId!)?.[0] ?? null;
    // Whether a durable assignment (completed or pending) was ever created for
    // this repair — drives the prompted-vs-incidental arm split below.
    const hasAssignment = assignedRepairIds.has(repair.successfulRepairResultId!);
    const first = deliberate
      ? (byUser.get(repair.user_id) ?? []).find((d) => d.debateId === deliberate.assigned_debate_id) ?? null
      : null;
    const deliberateCompletedAt = deliberate?.completed_at ? Date.parse(deliberate.completed_at) : null;
    // The first outcome is the explicitly assigned retest. After that point,
    // ordinary later opportunity-bearing debates are longitudinal follow-up
    // exposure, not re-labelled as the deliberate retest.
    const followups = deliberateCompletedAt === null
      ? []
      : (byUser.get(repair.user_id) ?? [])
          .filter((d) => d.debateId !== repair.debate_id && d.debateId !== deliberate?.assigned_debate_id)
          .filter((d) => Date.parse(d.completedAt) > deliberateCompletedAt)
          .filter((d) => hasOpportunity(repair.target_kind, d));
    const firstMeasurable = !!first && measurable && hasOpportunity(repair.target_kind, first);
    const exposure = firstMeasurable ? [first, ...followups] : [];
    const retestRecurrences = exposure.map((d) => weaknessPresent(d.kinds, kinds));
    const recurrenceIdx = retestRecurrences.indexOf(true);
    // Incidental arm: this repair never received a durable assignment, so its
    // only recurrence signal is ordinary opportunity-bearing debates that
    // arrived AFTER the repair. This never borrows a deliberate assignment —
    // a repair with a pending assignment stays out of the incidental arm
    // (it lives in the pending bucket, which is honest, not clean).
    const incidental = !hasAssignment
      ? (byUser.get(repair.user_id) ?? [])
          .filter((d) => d.debateId !== repair.debate_id)
          .filter((d) => Date.parse(d.completedAt) > repairedAt)
          .filter((d) => hasOpportunity(repair.target_kind, d))
      : [];
    const incidentalRecurred = incidental.length > 0 ? weaknessPresent(incidental[0].kinds, kinds) : null;
    return {
      userId: repair.user_id,
      debateId: repair.debate_id,
      targetKind: repair.target_kind,
      createdAt: repairedAtIso,
      accepted,
      measurable,
      hasAssignment,
      daysToRetest: deliberate?.completed_at
        ? Math.floor((Date.parse(deliberate.completed_at) - repairedAt) / 86_400_000)
        : null,
      firstRetestDebateId: deliberate?.assigned_debate_id ?? null,
      firstRetestRecurred: firstMeasurable ? retestRecurrences[0] : null,
      retestRecurrences,
      firstRecurrenceAtRetest: recurrenceIdx === -1 ? null : recurrenceIdx + 1,
      daysToFirstRecurrence:
        recurrenceIdx === -1
          ? null
          : Math.floor((Date.parse(exposure[recurrenceIdx].completedAt) - repairedAt) / 86_400_000),
      recurrencesAfterFirst: retestRecurrences.slice(1).filter(Boolean).length,
      retestsAfterFirst: Math.max(0, exposure.length - 1),
      recurredWithinFirstThree: exposure.length >= 3 ? retestRecurrences.slice(0, 3).some(Boolean) : null,
      eligibleRetests: exposure.length,
      // Incidental-exposure fields: populated only for repairs with no durable
      // assignment. measurable gates the recurrence flag — a non-measurable
      // kind (clarity) never produces an incidental recurrence reading.
      incidentalExposure: incidental.length,
      incidentalRecurred: measurable ? incidentalRecurred : null,
      incidentalDaysToFirstEligible:
        incidental.length > 0 && measurable
          ? Math.floor((Date.parse(incidental[0]!.completedAt) - repairedAt) / 86_400_000)
          : null,
    };
  });
}

export function buildRepairOutcomeFunnel(
  repairs: RepairRow[],
  debates: DebateWeaknessRow[],
  events: FunnelEventRow[],
  opts: { now?: string; minSample?: number; retests?: RepairRetestAnalyticsRow[] } = {},
): RepairOutcomeFunnel {
  const now = opts.now ?? new Date().toISOString();
  const minSample = opts.minSample ?? REPAIR_OUTCOME_MIN_SAMPLE;
  const attemptedEpisodes = collapseRepairAttempts(repairs);
  const successfulEpisodes = attemptedEpisodes.filter(
    (episode) => episode.succeeded && episode.firstSuccessAt && episode.successfulRepairResultId,
  );
  const rows = buildRepairOutcomeRows(repairs, debates, events, opts.retests ?? []);
  const withRetest = rows.filter((r) => r.firstRetestDebateId !== null);
  // Measurable = has a deterministic weakness detector (clarity does not). A
  // clarity repair's "recurrence" reading is a structural default (the detector
  // always returns 0), so clarity never enters a recurrence denominator — it is
  // counted and reported elsewhere, just never as a false "no recurrence".
  const measuredFirstRetests = withRetest.filter((r) => r.firstRetestRecurred !== null && r.measurable);
  const medianDaysToRetest = medianNumbers(withRetest.map((r) => r.daysToRetest as number));
  const starts = events.filter((e) => e.name === "repair_started" && e.debate_id);
  const acceptedCount = attemptedEpisodes.filter((repair) =>
    starts.some(
      (event) =>
        event.user_id === repair.user_id &&
        event.debate_id === repair.debate_id &&
        Date.parse(event.created_at) <= Date.parse(repair.firstAttemptAt),
    ),
  ).length;
  const firstRecurred = measuredFirstRetests.filter((r) => r.firstRetestRecurred).length;
  const unmatchedStarts = events.filter((e) => e.name === "repair_started" && !e.debate_id).length;

  // Opportunity-adjusted density across eligible retests AFTER the first.
  const densityRows = rows.filter((r) => r.retestsAfterFirst >= 1);
  const retestSlots = densityRows.reduce((s, r) => s + r.retestsAfterFirst, 0);
  const recurrencesInSlots = densityRows.reduce((s, r) => s + r.recurrencesAfterFirst, 0);

  // Fixed-window (first 3) recurrence, restricted to repairs that HAVE 3+
  // eligible retests — shorter exposure is reported separately, never guessed.
  const window3 = rows.filter((r) => r.recurredWithinFirstThree !== null);
  const within3Recurred = window3.filter((r) => r.recurredWithinFirstThree).length;
  const belowWindow3 = measuredFirstRetests.length - window3.length;

  // Time to first recurrence among repairs that recurred at some point;
  // the rest are censored (observed retests, no recurrence yet).
  const recurred = rows.filter((r) => r.firstRecurrenceAtRetest !== null);
  const censored = measuredFirstRetests.filter((r) => r.firstRecurrenceAtRetest === null).length;

  // Post-repair return: anchor each user at their FIRST repair completion.
  const anchors = new Map<string, string>();
  const sortedRepairs = [...successfulEpisodes]
    .filter((r) => Number.isFinite(Date.parse(r.firstSuccessAt ?? "")))
    .sort((a, b) => compareIsoAsc(a.firstSuccessAt!, b.firstSuccessAt!));
  for (const r of sortedRepairs) {
    if (!anchors.has(r.user_id)) anchors.set(r.user_id, r.firstSuccessAt!);
  }

  // Prompted vs incidental retest timing. The arm split is the DURABLE
  // assignment: a deliberate repair_retests row means the product prompted
  // this retest; a repair with NO assignment at all is measured only through
  // its ordinary follow-up debates (incidental). Repairs with a pending or
  // unobservable assignment are neither — they stay in the pending bucket,
  // which is honest rather than forcing them into an arm. Measurable rows only:
  // clarity carries no deterministic detector, so its recurrence flags are
  // structural defaults and would fabricate an arm rate.
  const timingRows = rows.filter((r) => r.measurable);
  // Prompted arm = measurable repairs with an explicit durable assignment whose
  // retest produced observable weakness evidence (the primary recurrence gate).
  const promptArm = timingRows.filter((r) => r.hasAssignment && r.firstRetestDebateId !== null && r.firstRetestRecurred !== null);
  const promptMeasured = promptArm;
  const promptRecurred = promptMeasured.filter((r) => r.firstRetestRecurred).length;
  // Incidental arm = measurable repairs with NO assignment; only those whose
  // first eligible follow-up debate can actually show a weakness count.
  const incidentalArm = timingRows.filter((r) => !r.hasAssignment && r.incidentalRecurred !== null);
  const incidentalMeasured = incidentalArm;
  const incidentalRecurredCount = incidentalMeasured.filter((r) => r.incidentalRecurred).length;
  const promptRate =
    promptMeasured.length >= minSample && promptMeasured.length > 0
      ? +(promptRecurred / promptMeasured.length).toFixed(3)
      : null;
  const incidentalRate =
    incidentalMeasured.length >= minSample && incidentalMeasured.length > 0
      ? +(incidentalRecurredCount / incidentalMeasured.length).toFixed(3)
      : null;
  const bothArmsMeasurable = promptRate !== null && incidentalRate !== null;
  const timingNote = bothArmsMeasurable
    ? "Observational arm comparison — users who follow the prompted retest may simply be more engaged; treat any gap as a hypothesis, not an effect."
    : `not yet comparable — prompted arm ${promptMeasured.length} measured, incidental arm ${incidentalMeasured.length} measured (each needs ${minSample}). No one-armed rate is reported.`;

  // Post-repair return BY ARM: anchors are users at their first repair; the arm
  // is that repair's class. A user whose first repair got a durable assignment
  // is "prompted"; one whose first repair had no assignment is "incidental".
  // Both arms are sample-gated identically to postRepairReturn, and the note
  // makes the causal-reading refusal explicit.
  const promptedAnchors = new Map<string, string>();
  const incidentalAnchors = new Map<string, string>();
  for (const [userId, anchorIso] of anchors) {
    const firstRow = rows.find((r) => r.userId === userId && r.createdAt === anchorIso);
    if (!firstRow?.measurable) continue;
    (firstRow.hasAssignment ? promptedAnchors : incidentalAnchors).set(userId, anchorIso);
  }
  const promptReturn = {
    d1: returnRateAfterAnchor(events, promptedAnchors, 1, now, minSample),
    d7: returnRateAfterAnchor(events, promptedAnchors, 7, now, minSample),
    d30: returnRateAfterAnchor(events, promptedAnchors, 30, now, minSample),
  };
  const incidentalReturn = {
    d1: returnRateAfterAnchor(events, incidentalAnchors, 1, now, minSample),
    d7: returnRateAfterAnchor(events, incidentalAnchors, 7, now, minSample),
    d30: returnRateAfterAnchor(events, incidentalAnchors, 30, now, minSample),
  };
  const returnNote =
    promptReturn.d7.rate === null || incidentalReturn.d7.rate === null
      ? `not yet comparable — prompted arm ${promptedAnchors.size} user${promptedAnchors.size === 1 ? "" : "s"}, incidental arm ${incidentalAnchors.size} user${incidentalAnchors.size === 1 ? "" : "s"} (each needs ${minSample} eligible). No arm-vs-arm D7 rate is claimed.`
      : "Observational cross-arm return — users whose first repair was prompted may simply be the more engaged users; treat any gap as a hypothesis about the prompt, not proof it caused the return.";

  return {
    attempts: repairs.length,
    repairs: rows.length,
    failedOnlyRepairs: attemptedEpisodes.length - successfulEpisodes.length,
    retryAttemptsCollapsed: Math.max(0, repairs.length - attemptedEpisodes.length),
    acceptance: {
      numerator: acceptedCount,
      denominator: attemptedEpisodes.length,
      sample: attemptedEpisodes.length,
      rate: attemptedEpisodes.length >= minSample ? +(acceptedCount / attemptedEpisodes.length).toFixed(3) : null,
      note: attemptedEpisodes.length >= minSample
        ? null
        : `not yet measurable — ${attemptedEpisodes.length} attempted repair episode${attemptedEpisodes.length === 1 ? "" : "s"} (need ${minSample})`,
    },
    unmatchedStarts,
    retestsObserved: withRetest.length,
    retestsPending: rows.length - withRetest.length,
    medianDaysToRetest,
    firstRetestRecurrence: {
      numerator: firstRecurred,
      denominator: measuredFirstRetests.length,
      sample: measuredFirstRetests.length,
      rate: measuredFirstRetests.length >= minSample ? +(firstRecurred / measuredFirstRetests.length).toFixed(3) : null,
      note: measuredFirstRetests.length >= minSample
        ? null
        : `not yet measurable — ${measuredFirstRetests.length} explicit retest${measuredFirstRetests.length === 1 ? "" : "s"} have loaded weakness evidence (need ${minSample})`,
    },
    recurrencePerEligibleRetest: {
      numerator: recurrencesInSlots,
      denominator: retestSlots,
      sample: densityRows.length,
      retestSlots,
      rate: densityRows.length >= minSample && retestSlots > 0 ? +(recurrencesInSlots / retestSlots).toFixed(3) : null,
      note: densityRows.length >= minSample
        ? `pooled over ${retestSlots} eligible retests (2nd+) from ${densityRows.length} repairs`
        : `not yet measurable — ${densityRows.length} repairs have a 2nd eligible retest (need ${minSample})`,
    },
    firstThreeExposure: {
      numerator: within3Recurred,
      denominator: window3.length,
      sample: window3.length,
      belowWindow: belowWindow3,
      rate: window3.length >= minSample ? +(within3Recurred / window3.length).toFixed(3) : null,
      note: window3.length >= minSample
        ? `${belowWindow3} repair${belowWindow3 === 1 ? "" : "s"} have fewer than 3 eligible retests and are excluded, never guessed`
        : `not yet measurable — ${window3.length} repairs have 3+ eligible retests (need ${minSample})`,
    },
    timeToFirstRecurrence: {
      medianDays: medianNumbers(recurred.map((r) => r.daysToFirstRecurrence as number)),
      observedRepairs: recurred.length,
      censoredRepairs: censored,
    },
    opportunitiesBeforeRecurrence: {
      median: medianNumbers(recurred.map((r) => (r.firstRecurrenceAtRetest as number) - 1)),
    },
    postRepairReturn: {
      d1: returnRateAfterAnchor(events, anchors, 1, now, minSample),
      d7: returnRateAfterAnchor(events, anchors, 7, now, minSample),
      d30: returnRateAfterAnchor(events, anchors, 30, now, minSample),
    },
    postRepairReturnByArm: {
      prompted: promptReturn,
      incidental: incidentalReturn,
      note: returnNote,
    },
    retestTiming: {
      prompted: {
        repairs: promptArm.length,
        measured: promptMeasured.length,
        recurred: promptRecurred,
        medianDaysToRetest: medianNumbers(promptMeasured.map((r) => r.daysToRetest as number)),
        rate: promptRate,
      },
      incidental: {
        repairs: incidentalArm.length,
        measured: incidentalMeasured.length,
        recurred: incidentalRecurredCount,
        medianDaysToRetest: medianNumbers(
          incidentalMeasured.map((r) => r.incidentalDaysToFirstEligible as number),
        ),
        rate: incidentalRate,
      },
      note: timingNote,
    },
    note: "Observational only — users who complete repairs differ from those who don't. Failed-only repair episodes remain attempt/conversion history and never enter effectiveness denominators. Successful episodes are anchored at their first successful rewrite, and the primary retest is the explicit durable repair_retests assignment. Later opportunity-bearing debates are follow-up exposure only. Recurrence density and fixed-window measures remain opportunity-adjusted, and never-recurred repairs are censored rather than assumed clean.",
  };
}

export interface FeedbackMissedSummary {
  /** Completed debates in the window that surfaced a weakness card. */
  completedDebates: number;
  /** Distinct debates a learner flagged "this feedback missed". */
  flaggedDebates: number;
  flaggedUsers: number;
  /** flaggedDebates / completedDebates; null below the sample gate. */
  flagRate: number | null;
  note: string;
}

/**
 * Learner "this feedback missed" flags. Self-reported and unvalidated: a flag
 * is a calibration signal, not a measured judge error rate.
 */
export function summarizeFeedbackMissed(rows: FunnelEventRow[], minSample = FUNNEL_MIN_SAMPLE): FeedbackMissedSummary {
  const completed = new Set<string>();
  const flagged = new Set<string>();
  const users = new Set<string>();
  for (const r of rows) {
    if (r.name === "debate_completed" && r.debate_id) completed.add(r.debate_id);
    if (r.name === "weakness_feedback_missed") {
      flagged.add(r.debate_id ?? `${r.user_id}:${r.created_at}`);
      users.add(r.user_id);
    }
  }
  const completedDebates = completed.size;
  const flagRate = completedDebates >= minSample ? +(flagged.size / completedDebates).toFixed(3) : null;
  return {
    completedDebates,
    flaggedDebates: flagged.size,
    flaggedUsers: users.size,
    flagRate,
    note:
      flagRate === null
        ? `Not yet measurable: fewer than ${minSample} completed debates with ids. Flags are self-reported and unvalidated.`
        : "Self-reported by learners and unvalidated: a calibration signal, not a judge error rate.",
  };
}
