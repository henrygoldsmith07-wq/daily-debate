import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "./backend/env";
import { createServiceClient } from "./backend/server";

// Distributed fixed-window limiter. State lives in the app-owned Postgres
// rate_limits table so every serverless instance shares counters. Without a
// configured database it falls back to a process-local Map for guest mode and
// unit tests.

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface RateLimitOptions {
  name: string;
  limit: number;
  windowMs: number;
  /** When the shared limiter is configured but unavailable, deny instead of
   * falling back to a per-process bucket. Use for authentication boundaries. */
  failClosed?: boolean;
}

// ---- Fallback (process-local) used when Postgres is unavailable -----------

interface Bucket {
  count: number;
  resetAt: number;
}
const buckets = new Map<string, Bucket>();
function pruneIfNeeded(now: number) {
  if (buckets.size < 5000) return;
  for (const [k, v] of buckets) if (now >= v.resetAt) buckets.delete(k);
}
function localRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  pruneIfNeeded(now);
  const existing = buckets.get(key);
  if (!existing || now >= existing.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: limit - 1, retryAfterSeconds: 0 };
  }
  if (existing.count >= limit) {
    return { ok: false, remaining: 0, retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }
  existing.count += 1;
  return { ok: true, remaining: limit - existing.count, retryAfterSeconds: 0 };
}
export function __localRateLimitForTests(key: string, limit: number, windowMs: number) {
  // Exposed for unit tests without needing Postgres.
  return localRateLimit(key, limit, windowMs);
}
export function __clearBucketsForTests() {
  buckets.clear();
}

// ---- Public API ----------------------------------------------------------

export function getClientIp(request: Request): string {
  return clientIpFromHeaders(request.headers);
}

/** Header-level form of getClientIp, for server actions that only have `headers()`. */
export function clientIpFromHeaders(headers: Pick<Headers, "get">): string {
  // Prefer `x-real-ip`, then the LAST hop of `x-forwarded-for`.
  //
  // The previous implementation took the FIRST entry of x-forwarded-for, which
  // is the client-controlled, spoofable end on most platforms: a caller can
  // rotate the header value and reset every IP bucket, defeating the throttle
  // that is the only limit on unauthenticated routes such as /api/health and
  // challenge-code preview.
  //
  // `x-real-ip` is set by the platform and cannot be forged by the caller;
  // when it is absent, the last x-forwarded-for entry is the closest proxy's
  // view of the peer, which is still harder to rotate than the first entry.
  // Neither value is trusted as an identity — they are only a throttle key, and
  // every authenticated route additionally buckets on the verified user id.
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((hop) => hop.trim())
      .filter(Boolean);
    if (hops.length) return hops[hops.length - 1];
  }
  return "unknown";
}

export async function checkRateLimitKey(key: string, options: RateLimitOptions): Promise<RateLimitResult> {
  const scopedKey = `${options.name}:${key}`;
  const distributedConfigured = isDatabaseConfigured();
  let result: RateLimitResult | null = null;
  try {
    result = await dbRateLimit(scopedKey, options.limit, options.windowMs);
  } catch {
    result = null;
  }
  if (!result && distributedConfigured && options.failClosed) {
    return { ok: false, remaining: 0, retryAfterSeconds: 60 };
  }
  return result ?? localRateLimit(scopedKey, options.limit, options.windowMs);
}

async function dbRateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult | null> {
  // Returns null on unavailability so caller can fall back to local.
  if (!isDatabaseConfigured()) return null;

  const db = createServiceClient();
  const now = Date.now();

  const { data: rows, error } = await db.rpc("increment_rate_limit", {
    p_key: key,
    p_window_ms: windowMs,
  });
  const row = Array.isArray(rows) ? (rows[0] as { new_count: number; new_reset_at: string } | undefined) : undefined;
  if (error || !row) return null;

  const count = Number(row.new_count);
  const resetMs = new Date(row.new_reset_at).getTime();
  if (count > limit) {
    const retryAfterSeconds = Number.isFinite(resetMs)
      ? Math.max(1, Math.ceil((resetMs - now) / 1000))
      : Math.max(1, Math.ceil(windowMs / 1000));
    return { ok: false, remaining: 0, retryAfterSeconds };
  }
  return { ok: true, remaining: limit - count, retryAfterSeconds: 0 };
}

// Keep sync signature used previously for convenience: callers already `await` the outer handler,
// so make this async and handle internally. The route `if (limited) return limited` still works.
// For clarity, export a new name too.
export async function checkRateLimit(request: Request, options: RateLimitOptions): Promise<NextResponse | null> {
  const ip = getClientIp(request);
  const result = await checkRateLimitKey(ip, options);

  if (result.ok) return null;
  return NextResponse.json(
    { error: "Too many requests. Please wait a moment and try again." },
    { status: 429, headers: { "Retry-After": String(result.retryAfterSeconds), "Cache-Control": "no-store" } },
  );
}

// Backwards compat: some callers import `rateLimit` directly.
// Expose the local variant under that name so tests that did `rateLimit(key, n, w)` keep working
// and don't accidentally hit the DB.
export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  return localRateLimit(key, limit, windowMs);
}
