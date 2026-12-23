// Canonical YYYY-MM-DD day-key validation.
//
// Date.parse rolls non-existent days forward (2026-02-30 -> 2026-03-02) and
// returns NaN for impossible months (2026-13-01), so a shape-only regex
// accepts keys that name no real calendar day. One round-trip check shared by
// every module that validates a day key, so the copies cannot drift apart.

const DAY_MS = 86_400_000;

/** True when `value` is a real calendar day written as YYYY-MM-DD. */
export function isRealDayKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

/** UTC midnight (ms) for a real day key, or null when the key is not a real day. */
export function dayKeyToTime(value: unknown): number | null {
  return isRealDayKey(value) ? Date.parse(`${value}T00:00:00Z`) : null;
}

/** Whole UTC days since the Unix epoch for a real day key, or null. */
export function dayKeyToNumber(value: unknown): number | null {
  const time = dayKeyToTime(value);
  return time === null ? null : Math.round(time / DAY_MS);
}

/** YYYY-MM-DD for a whole UTC day number. */
export function dayNumberToKey(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}
