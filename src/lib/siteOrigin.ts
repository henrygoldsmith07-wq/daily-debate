// The public origin of the deployed app, resolved the same way the
// password-reset email resolves it (src/lib/backend/resetEmail.ts):
// an explicit APP_BASE_URL first, then the Vercel environment, then the
// known production home. Development falls back to localhost so local
// metadata never claims a production address. Pure module: no server-only
// imports, so the resolution is unit-testable.

export const DEFAULT_SITE_ORIGIN = "https://daily-debate-brown.vercel.app";

type SiteOriginEnv = Partial<
  Pick<NodeJS.ProcessEnv, "APP_BASE_URL" | "VERCEL_PROJECT_PRODUCTION_URL" | "VERCEL_URL" | "NODE_ENV">
>;

export function siteOrigin(env: SiteOriginEnv = process.env): string {
  const explicit = env.APP_BASE_URL?.trim();
  if (explicit) {
    try {
      const url = new URL(explicit);
      if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
    } catch {
      // Fall through to the next source; a malformed explicit value must
      // not take the metadata down with it.
    }
  }

  const vercelHost = env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || env.VERCEL_URL?.trim();
  if (vercelHost) {
    try {
      const url = new URL(/^https?:\/\//i.test(vercelHost) ? vercelHost : `https://${vercelHost}`);
      if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
    } catch {
      // Fall through to the next source; a malformed Vercel value must not
      // take the metadata down with it.
    }
  }

  if (env.NODE_ENV !== "production") return "http://localhost:3000";
  return DEFAULT_SITE_ORIGIN;
}
