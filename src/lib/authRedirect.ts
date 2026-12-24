/**
 * Accept only same-origin relative application paths for post-auth redirects.
 * This blocks protocol-relative URLs, absolute URLs and backslash variants that
 * browsers can interpret as external navigation.
 */
export function safeReturnPath(value: unknown, fallback = "/"): string {
  if (typeof value !== "string") return fallback;
  const candidate = value.trim();
  if (!candidate.startsWith("/") || candidate.startsWith("//") || candidate.includes("\\")) {
    return fallback;
  }
  if (candidate.startsWith("/login")) return fallback;
  try {
    const parsed = new URL(candidate, "https://daily-debate.invalid");
    if (parsed.origin !== "https://daily-debate.invalid") return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * The login page opens on "Sign in" by default. Every "Create a free account"
 * entry point links here instead, so a new visitor lands on the sign-up tab
 * rather than a sign-in form for an account they do not have yet.
 */
export const SIGN_UP_PATH = "/login?mode=signup";

/**
 * The login URL for a signed-out visitor who was trying to do something on a
 * page: carries the page to return to and, when the login page should say why
 * they were sent there, `reason=sign-in-required`.
 */
export function loginHref(nextPath: string, options: { reason?: "sign-in-required" } = {}): string {
  const params = new URLSearchParams();
  if (options.reason) params.set("reason", options.reason);
  params.set("next", nextPath);
  return `/login?${params.toString()}`;
}

export type AuthMode = "sign-in" | "sign-up";

/** Read the `?mode=` query value; anything but "signup" opens sign-in. */
export function authModeFromParam(value: unknown): AuthMode {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === "signup" ? "sign-up" : "sign-in";
}
