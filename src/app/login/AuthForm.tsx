"use client";

import { useActionState, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import Link from "next/link";
import { signIn, signUp, type AuthState } from "./actions";
import type { AuthMode } from "@/lib/authRedirect";
import { GUEST_LOOP_STORAGE_KEY, parseGuestLoopSummary, encodeGuestLoopSummary } from "@/lib/guestLoop";

const initialState: AuthState = { error: null };

function readGuestLoopJson(): string {
  try {
    const raw = window.localStorage.getItem(GUEST_LOOP_STORAGE_KEY);
    const parsed = parseGuestLoopSummary(raw);
    return parsed ? encodeGuestLoopSummary(parsed) : "";
  } catch {
    return "";
  }
}

function subscribeGuestLoop(onStoreChange: () => void): () => void {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
}

export default function AuthForm({
  nextPath = "/",
  initialMode = "sign-in",
}: {
  nextPath?: string;
  /** `/login?mode=signup` opens on Create account (every sign-up CTA links there). */
  initialMode?: AuthMode;
}) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  // Controlled inputs, not uncontrolled: React 19 resets a form when its
  // action settles, even when the action returned an error state, and the
  // reset wiped the typed display name, email and password on every failed
  // attempt. A controlled input survives the reset because its default
  // tracks its value.
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const timeZoneRef = useRef<HTMLInputElement>(null);

  function prepareTimeZone() {
    if (!timeZoneRef.current) return;
    timeZoneRef.current.value = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  }
  const [signInState, signInAction, signInPending] = useActionState(signIn, initialState);
  const [signUpState, signUpAction, signUpPending] = useActionState(signUp, initialState);

  const action = mode === "sign-in" ? signInAction : signUpAction;
  const state = mode === "sign-in" ? signInState : signUpState;
  const pending = mode === "sign-in" ? signInPending : signUpPending;

  // A completed guest practice loop rides along to signup so the new account
  // keeps the result instead of starting from zero. useSyncExternalStore keeps
  // the server render empty (no hydration mismatch) and avoids setState-in-effect.
  const guestLoopJson = useSyncExternalStore(
    subscribeGuestLoop,
    readGuestLoopJson,
    () => "",
  );

  function selectMode(next: "sign-in" | "sign-up") {
    setMode(next);
  }

  function onTabKeyDown(event: KeyboardEvent) {
    // WAI-ARIA tab keyboard interaction: arrows move between the two tabs.
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = mode === "sign-in" ? "sign-up" : "sign-in";
    selectMode(next);
    // WAI-ARIA tabs: focus must follow the newly selected tab, otherwise the
    // focused tab announces as unselected while its panel is now displayed.
    document.getElementById(next === "sign-in" ? "auth-tab-signin" : "auth-tab-signup")?.focus();
  }

  return (
    <div className="login-form" data-testid="login-auth-form">
      <div className="login-form-tabs flex gap-4" role="tablist" aria-label="Authentication mode">
        <button
          type="button"
          role="tab"
          id="auth-tab-signin"
          aria-selected={mode === "sign-in"}
          aria-controls="auth-panel"
          tabIndex={mode === "sign-in" ? 0 : -1}
          onClick={() => selectMode("sign-in")}
          onKeyDown={onTabKeyDown}
          className={`-mb-px border-b-2 px-1 pb-2 text-sm font-medium ${
            mode === "sign-in" ? "border-[var(--accent)] text-[var(--foreground)]" : "border-transparent text-ink3"
          }`}
        >
          Sign in
        </button>
        <button
          type="button"
          role="tab"
          id="auth-tab-signup"
          aria-selected={mode === "sign-up"}
          aria-controls="auth-panel"
          tabIndex={mode === "sign-up" ? 0 : -1}
          onClick={() => selectMode("sign-up")}
          onKeyDown={onTabKeyDown}
          className={`-mb-px border-b-2 px-1 pb-2 text-sm font-medium ${
            mode === "sign-up" ? "border-[var(--accent)] text-[var(--foreground)]" : "border-transparent text-ink3"
          }`}
        >
          Create account
        </button>
      </div>

      <form
        action={action}
        onSubmit={prepareTimeZone}
        className="flex flex-col gap-4"
        role="tabpanel"
        id="auth-panel"
        aria-labelledby={mode === "sign-in" ? "auth-tab-signin" : "auth-tab-signup"}
      >
        <input type="hidden" name="next" value={nextPath} />
        <input ref={timeZoneRef} type="hidden" name="timeZone" defaultValue="UTC" />
        <input type="hidden" name="guestContext" value={guestLoopJson} />
        {mode === "sign-up" && (
          <p className="login-form-copy">
            Free. Your progress, skill scores and history carry over from one day to the next.
          </p>
        )}
        {mode === "sign-up" && (
          <label className="flex flex-col gap-1 text-sm">
            Display name
            <input
              name="displayName"
              type="text"
              autoComplete="nickname"
              autoCapitalize="words"
              enterKeyHint="next"
              spellCheck={false}
              maxLength={40}
              placeholder="Optional · shown on the leaderboard"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              className="rounded border border-[var(--rule)] bg-transparent px-3 py-2 text-sm"
            />
          </label>
        )}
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
            enterKeyHint="next"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="rounded border border-[var(--rule)] bg-transparent px-3 py-2 text-sm"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Password
          <input
            name="password"
            type="password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            minLength={8}
            maxLength={128}
            enterKeyHint="go"
            autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
            aria-describedby={mode === "sign-up" ? "password-hint" : undefined}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="rounded border border-[var(--rule)] bg-transparent px-3 py-2 text-sm"
          />
        </label>
        {mode === "sign-up" && (
          <p id="password-hint" className="-mt-2 text-xs text-ink3">
            At least 8 characters.
          </p>
        )}

        {mode === "sign-in" && (
          <Link
            href="/login/forgot-password"
            className="text-xs text-ink3 underline-offset-4 hover:underline"
          >
            Forgot password?
          </Link>
        )}

        {state.error && (
          <p role="alert" className="text-sm text-[var(--bad)]">
            {state.error}
          </p>
        )}

        <button type="submit" data-testid="auth-submit" disabled={pending} className="btn btn-primary px-4 py-2 text-sm disabled:opacity-40">
          {pending ? "Please wait…" : mode === "sign-in" ? "Sign in" : "Create account"}
        </button>
      </form>
    </div>
  );
}
