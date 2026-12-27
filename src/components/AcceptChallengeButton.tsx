"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { loginHref } from "@/lib/authRedirect";

export default function AcceptChallengeButton({ code, signedIn }: { code: string; signedIn: boolean }) {
  const router = useRouter();
  const returnPath = `/challenge/${code}`;
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setAccepting(true);
    setError(null);
    try {
      const res = await fetch(`/api/challenges/${code}`, { method: "POST" });
      const data = await res.json();
      if (res.status === 401) {
        router.push(loginHref(returnPath, { reason: "sign-in-required" }));
        return;
      }
      if (!res.ok) throw new Error(data.error || "Failed to accept the challenge.");
      router.push(`/pvp/${data.matchId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to accept the challenge.");
      setAccepting(false);
    }
  }

  if (!signedIn) {
    return (
      <div className="flex flex-col items-center gap-2">
        <Link
          href={loginHref(returnPath, { reason: "sign-in-required" })}
          className="btn btn-primary px-6 py-2.5 text-sm uppercase tracking-wide"
          data-testid="accept-challenge"
        >
          Accept challenge
        </Link>
        <p className="text-xs text-ink3">Sign in or create an account, then you&apos;ll return here to accept.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        onClick={accept}
        disabled={accepting}
        className="btn btn-primary px-6 py-2.5 text-sm uppercase tracking-wide disabled:opacity-40"
        data-testid="accept-challenge"
      >
        {accepting ? "Accepting…" : "Accept challenge"}
      </button>
      {error && <p className="text-sm text-[var(--bad)]" role="alert">{error}</p>}
    </div>
  );
}
