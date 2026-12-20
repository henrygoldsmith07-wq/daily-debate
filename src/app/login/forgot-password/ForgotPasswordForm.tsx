"use client";

import { useActionState, useState } from "react";
import { requestPasswordReset, type AuthState } from "../actions";

const initialState: AuthState = { error: null };

/**
 * Forgot-password form. On success it tells the user to check their email
 * without ever confirming whether the address exists — the same
 * non-enumeration rule as the backend.
 */
export default function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, initialState);
  const [submitted, setSubmitted] = useState(false);
  // Controlled, not uncontrolled: React 19 resets a form when its action
  // settles, even when the action returned an error state, and the reset
  // wiped the typed email on every failed request. A controlled input
  // survives the reset because its default tracks its value.
  const [email, setEmail] = useState("");

  if (submitted && !state.error) {
    return (
      <div role="status" className="login-form login-form-success">
        <h2 className="login-form-title">Check your inbox</h2>
        <p className="login-form-copy">
          If an account exists for that email, check for a reset message. The link is valid for 30 minutes. If nothing
          arrives after a few minutes, try again in case email delivery is temporarily unavailable.
        </p>
      </div>
    );
  }

  return (
    <div className="login-form">
      <div className="login-form-head">
        <h2 className="login-form-title">Reset your password</h2>
        <p className="login-form-copy">Enter your account email and we will send a reset link.</p>
      </div>

      <form
        action={async (formData) => {
          await action(formData);
          setSubmitted(true);
        }}
        className="login-form-fields"
      >
        <label className="flex flex-col gap-1 text-sm">
          Email
          <input
            name="email"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            inputMode="email"
            enterKeyHint="send"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="rounded border border-[var(--rule)] bg-transparent px-3 py-2 text-sm"
          />
        </label>

        {state.error && (
          <p role="alert" className="text-sm text-[var(--bad)]">
            {state.error}
          </p>
        )}

        <button type="submit" disabled={pending} className="btn btn-primary px-4 py-2 text-sm disabled:opacity-40">
          {pending ? "Please wait…" : "Send reset link"}
        </button>
      </form>
    </div>
  );
}
