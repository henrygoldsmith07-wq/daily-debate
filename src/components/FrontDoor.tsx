import type { ReactNode } from "react";
import LegalLinks from "@/components/LegalLinks";

// A real curated motion from src/lib/topicFallbacks.ts, quoted verbatim so the
// sample never invents a product claim. The argument sentences are explicitly
// labelled an illustration, not a user's work or a stored result.
const SAMPLE_MOTION = "A four-day work week should become the standard full-time schedule";

/**
 * Shared shell for the unauthenticated front door. Every threshold screen shows
 * the same wordmark, one-line loop and labelled margin repair, so a visitor who
 * arrives from a reset email still recognises the product. The child is the
 * single job of that screen and stays the primary action in the right column.
 */
export default function FrontDoor({ children, caption }: { children: ReactNode; caption?: string }) {
  return (
    <main className="login-door">
      <div className="login-margin">
        <div className="login-brand">
          <h1 className="login-wordmark">Daily Debate</h1>
          <p className="login-loop">
            Argue once. One weak reason gets named. Repair it, then try again tomorrow.
          </p>
        </div>

        <section className="login-repair" aria-labelledby="login-repair-title" data-testid="login-sample-repair">
          <div className="login-repair-head">
            <h2 id="login-repair-title">One repair, in the margin</h2>
            <span>Sample · not your work</span>
          </div>
          <p className="login-motion-chip">Motion: {SAMPLE_MOTION}</p>
          <div className="login-preview-original">
            <p className="login-preview-label">First draft</p>
            <blockquote>&ldquo;A four-day week just makes people happier, so it should be standard.&rdquo;</blockquote>
          </div>
          <div className="login-preview-rewrite">
            <p className="login-preview-label">After one repair</p>
            <blockquote>
              &ldquo;A four-day week should be standard <mark>because a 32-hour schedule held output steady while sick days fell in the Iceland trials</mark>.&rdquo;
            </blockquote>
          </div>
          <p className="login-repair-caption">
            {caption ?? "That is the whole job. Sign in to keep your own repairs."}
          </p>
        </section>
      </div>

      <div className="login-auth">{children}</div>

      <LegalLinks className="login-legal" />
    </main>
  );
}
