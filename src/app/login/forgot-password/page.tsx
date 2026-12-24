import Link from "next/link";
import FrontDoor from "@/components/FrontDoor";
import ForgotPasswordForm from "./ForgotPasswordForm";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Reset your password",
  // An auth wall: crawlable so the directive is seen, never indexed.
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return (
    <FrontDoor>
      <ForgotPasswordForm />
      <Link href="/login" className="login-secondary">
        Back to sign in
      </Link>
    </FrontDoor>
  );
}
