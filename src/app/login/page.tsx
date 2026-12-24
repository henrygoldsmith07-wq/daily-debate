import Link from "next/link";
import FrontDoor from "@/components/FrontDoor";
import AuthForm from "./AuthForm";
import { isDatabaseConfigured } from "@/lib/backend/env";
import { authModeFromParam, safeReturnPath } from "@/lib/authRedirect";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Sign in",
  // The auth wall stays crawlable on purpose so this directive is seen.
  robots: { index: false, follow: false },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; mode?: string | string[]; reason?: string | string[] }>;
}) {
  const params = await searchParams;
  const nextPath = safeReturnPath(Array.isArray(params.next) ? params.next[0] : params.next);
  const initialMode = authModeFromParam(params.mode);
  const reason = Array.isArray(params.reason) ? params.reason[0] : params.reason;
  // The routing proxy sends a signed-out visitor here from a protected page
  // with reason=sign-in-required and the page in next. Say so, so the form
  // does not read as a generic sign-in wall.
  const returningToPage = reason === "sign-in-required" && nextPath !== "/";
  const caption = returningToPage
    ? "Sign in or create a free account to open that page. You'll go straight there afterwards."
    : "That is the whole job. Sign in or create a free account to keep your own repairs.";

  return (
    <FrontDoor caption={caption}>
      {isDatabaseConfigured() ? (
        <>
          <AuthForm nextPath={nextPath} initialMode={initialMode} />
          <Link href="/" className="login-secondary">
            Try a guest debate first — no account needed
          </Link>
        </>
      ) : (
        <div className="login-unavailable surface-card">
          <h2 className="font-semibold">Sign-in is temporarily unavailable</h2>
          <p className="mt-2 text-sm text-ink3">
            Daily Debate is still available in guest mode while account services are restored.
          </p>
          <Link href="/" className="btn btn-primary mt-4 inline-flex px-4 py-2 text-sm">
            Try a guest debate
          </Link>
        </div>
      )}
    </FrontDoor>
  );
}
