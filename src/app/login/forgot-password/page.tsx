import Link from "next/link";
import FrontDoor from "@/components/FrontDoor";
import ForgotPasswordForm from "./ForgotPasswordForm";

export const dynamic = "force-dynamic";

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
