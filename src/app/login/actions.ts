"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/backend/server";
import { checkRateLimitKey, clientIpFromHeaders } from "@/lib/rateLimit";
import { safeReturnPath } from "@/lib/authRedirect";
import { normalizeIanaTimeZone } from "@/lib/timeZone";
import { guestContextWriteFailureLog, parseGuestLoopSummary } from "@/lib/guestLoop";

export interface AuthState {
  error: string | null;
}

const AUTH_LIMIT_MESSAGE = "Too many attempts. Please wait a little before trying again.";

function privateIdentity(value: string): string {
  return createHash("sha256").update(value.trim().toLowerCase()).digest("hex").slice(0, 24);
}

async function authActionLimited(
  name: string,
  identity: string,
  limits: { ip: number; identity: number; windowMs: number },
): Promise<boolean> {
  // The e2e suite signs in ~20 times from one CI IP inside one limit window,
  // which sits exactly on the sign-in IP budget, so one failed spec's retry
  // cascaded into "Too many attempts" for every later sign-in. E2E_AUTH_LIMITS
  // is set only by the Playwright harness (and the e2e workflow), never in
  // production: it widens the buckets instead of removing them, so the
  // limiter still runs and can still fail closed.
  const scale = process.env.E2E_AUTH_LIMITS === "relaxed" ? 50 : 1;
  // Same platform-trusted extraction as the API routes: the first
  // x-forwarded-for entry is caller-controlled and would let a client rotate
  // it to reset the per-IP auth bucket.
  const ip = clientIpFromHeaders(await headers());
  const [ipResult, identityResult] = await Promise.all([
    checkRateLimitKey(`ip:${ip}`, { name, limit: limits.ip * scale, windowMs: limits.windowMs, failClosed: true }),
    checkRateLimitKey(`identity:${privateIdentity(identity)}`, {
      name,
      limit: limits.identity * scale,
      windowMs: limits.windowMs,
      failClosed: true,
    }),
  ]);
  return !ipResult.ok || !identityResult.ok;
}

export async function signIn(_prevState: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email"));
  const nextPath = safeReturnPath(formData.get("next"));
  if (await authActionLimited("auth-sign-in", email, { ip: 20, identity: 8, windowMs: 15 * 60_000 })) {
    return { error: AUTH_LIMIT_MESSAGE };
  }
  const db = await createClient();
  const { data, error } = await db.auth.signInWithPassword({
    email,
    password: String(formData.get("password")),
  });
  if (error) return { error: error.message };

  // Existing accounts created before timezone capture initialize it once.
  // A non-UTC stored preference is never overwritten implicitly on sign-in.
  const timeZone = normalizeIanaTimeZone(formData.get("timeZone"));
  if (data.user) {
    const { data: profile } = await db
      .from("profiles")
      .select("timezone, timezone_initialized_at")
      .eq("id", data.user.id)
      .single();
    if (profile && !profile.timezone_initialized_at) {
      await db
        .from("profiles")
        .update({ timezone: timeZone, timezone_initialized_at: new Date().toISOString() })
        .eq("id", data.user.id)
        .is("timezone_initialized_at", null);
    }
  }

  revalidatePath("/", "layout");
  redirect(nextPath);
}

export async function signUp(_prevState: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email"));
  const nextPath = safeReturnPath(formData.get("next"));
  if (await authActionLimited("auth-sign-up", email, { ip: 8, identity: 3, windowMs: 60 * 60_000 })) {
    return { error: AUTH_LIMIT_MESSAGE };
  }
  // A completed guest practice loop is carried into the new account so the
  // first signed-in experience starts from that result. Re-validated and
  // bounded here — the client value is never trusted as-is.
  const guestContext = parseGuestLoopSummary(formData.get("guestContext"));
  const db = await createClient();
  const { data, error } = await db.auth.signUp({
    email,
    password: String(formData.get("password")),
    options: {
      data: {
        display_name: String(formData.get("displayName") || ""),
        time_zone: normalizeIanaTimeZone(formData.get("timeZone")),
      },
    },
  });
  if (error) return { error: error.message };

  if (guestContext && data.user) {
    // Best-effort carry-through: the account already exists either way, and a
    // database that has not applied migration 036 (profiles.guest_context)
    // must still get a working account. A schema-lagging write is skipped
    // with exactly one log line; anything else is logged at error level for
    // diagnosis. The signup itself is never failed by this write.
    const result = await db.from("profiles").update({ guest_context: guestContext }).eq("id", data.user.id);
    const failureLog = guestContextWriteFailureLog(result.error);
    if (failureLog) console.error(failureLog);
  }

  revalidatePath("/", "layout");
  redirect(nextPath);
}

export async function signOut() {
  const db = await createClient();
  await db.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/login");
}

export async function requestPasswordReset(_prevState: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email"));
  if (await authActionLimited("auth-reset-request", email, { ip: 8, identity: 4, windowMs: 15 * 60_000 })) {
    return { error: AUTH_LIMIT_MESSAGE };
  }
  const db = await createClient();
  const { error } = await db.auth.requestPasswordReset(email);
  if (error) return { error: error.message };
  return { error: null };
}

export async function resetPassword(_prevState: AuthState, formData: FormData): Promise<AuthState> {
  const token = String(formData.get("token"));
  if (await authActionLimited("auth-reset-consume", token, { ip: 20, identity: 8, windowMs: 15 * 60_000 })) {
    return { error: AUTH_LIMIT_MESSAGE };
  }
  const db = await createClient();
  const { error } = await db.auth.resetPassword({
    token,
    newPassword: String(formData.get("newPassword")),
  });
  if (error) return { error: error.message };
  return { error: null };
}
