"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { resetPassword, type AuthState } from "../actions";

const initialState: AuthState = { error: null };

/**
 * Reset-password form. Reads the token from the reset link's query string,
 * submits it with the new password, and on success sends the user back to
 * sign in (all prior sessions were revoked when the token was consumed).
 */
export default function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [state, action, pending] = useActionState(resetPassword, initialState);
  const [done, setDone] = useState(false);
  // Controlled, not uncontrolled: React 19 resets a form when its action
  // settles, even when the action returned an error state, and the reset
  // wiped the typed password on every failed attempt. A controlled input
  // survives the reset because its default tracks its value.
  const [newPassword, setNewPassword] = useState("");

  if (done && !state.error) {
    return (
      <div role="status" className="login-form login-form-success">
        <h2 className="login-form-title">Password updated</h2>
        <p className="login-form-copy">
          Your password has been changed. For your security, all previous sign-ins were ended. Sign in with your new
          password to continue.
        </p>
        <Link href="/login" className="btn btn-primary login-success-action">
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="login-form">
      <div className="login-form-head">
        <h2 className="login-form-title">Choose a new password</h2>
        <p className="login-form-copy">Enter a new password for your account.</p>
      </div>

      <form
        action={async (formData) => {
          await action(formData);
          setDone(true);
        }}
        className="login-form-fields"
      >
        <input type="hidden" name="token" value={token} />

        {!token && (
          <div className="login-form-alert">
            <p role="alert" className="text-[var(--bad)]">
              This link is missing its reset token. Use the link from your email, or request a new one.
            </p>
            <Link href="/login/forgot-password" className="login-inline-link">
              Request a new reset link
            </Link>
          </div>
        )}

        <label className="flex flex-col gap-1 text-sm">
          New password
          <input
            name="newPassword"
            type="password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            minLength={8}
            maxLength={128}
            autoComplete="new-password"
            enterKeyHint="go"
            aria-describedby="reset-password-hint"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            className="rounded border border-[var(--rule)] bg-transparent px-3 py-2 text-sm"
          />
        </label>
        <p id="reset-password-hint" className="-mt-2 text-xs text-ink3">
          At least 8 characters.
        </p>

        {state.error && (
          <p role="alert" className="text-sm text-[var(--bad)]">
            {state.error}
          </p>
        )}

        <button type="submit" disabled={pending || !token} className="btn btn-primary px-4 py-2 text-sm disabled:opacity-40">
          {pending ? "Please wait…" : "Update password"}
        </button>
      </form>
    </div>
  );
}
