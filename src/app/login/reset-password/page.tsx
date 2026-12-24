import Link from "next/link";
import { Suspense } from "react";
import FrontDoor from "@/components/FrontDoor";
import ResetPasswordForm from "./ResetPasswordForm";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Choose a new password",
  // An auth wall: crawlable so the directive is seen, never indexed.
  robots: { index: false, follow: false },
};

// The form reads the token from searchParams under a Suspense boundary. A null
// fallback was a blank wait; this skeleton holds the final layout while it
// resolves and is hidden from assistive tech, with a polite status line.
function FormSkeleton() {
  return (
    <div className="login-form-skeleton" role="status">
      <span className="sr-only">Loading password form…</span>
      <span className="login-skeleton-line" aria-hidden="true" />
      <span className="login-skeleton-field" aria-hidden="true" />
      <span className="login-skeleton-button" aria-hidden="true" />
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <FrontDoor>
      <Suspense fallback={<FormSkeleton />}>
        <ResetPasswordForm />
      </Suspense>
      <Link href="/login" className="login-secondary">
        Back to sign in
      </Link>
    </FrontDoor>
  );
}
