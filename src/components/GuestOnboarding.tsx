"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { SIGN_UP_PATH } from "@/lib/authRedirect";
import { SPRINT_ESTIMATE_MINUTES, SPRINT_ROUNDS } from "@/lib/sprint";

/**
 * First-run guest onboarding (29 Dec 2026 UI pass).
 *
 * Follows the onboarding playbook: ask the goal, ask what is holding the
 * learner back, then route that answer to the real feature which addresses it
 * and show a preview of the payoff. The preview is labelled sample content
 * from the product's own curated example; nothing here is stored server-side.
 * Permissions and the account ask come later, once the learner has seen the
 * loop work (the guest result's sign-up moment).
 */
export const GUEST_ONBOARDING_KEY = "daily-debate:onboarding-v1";

type GoalId = "feet" | "win" | "spot" | "club";
type HoldbackId = "evidence" | "rebuttal" | "clarity" | "logic" | "freeze";

const GOALS: Array<{ id: GoalId; label: string; detail: string }> = [
  { id: "feet", label: "Think on my feet", detail: "Answer quickly, without freezing" },
  { id: "win", label: "Win real arguments", detail: "Make a case that holds up" },
  { id: "spot", label: "Spot weak reasoning", detail: "See the gap in a claim" },
  { id: "club", label: "Debate club or class", detail: "Practise between sessions" },
];

const HOLDBACKS: Array<{ id: HoldbackId; label: string; detail: string }> = [
  { id: "evidence", label: "I claim without evidence", detail: "I say what I think, then stall on why" },
  { id: "rebuttal", label: "I don't answer the other side", detail: "I repeat my point instead of meeting theirs" },
  { id: "clarity", label: "I ramble under pressure", detail: "My point gets lost by the third sentence" },
  { id: "logic", label: "I can't spot a weak link", detail: "I miss leaps and unsupported steps" },
  { id: "freeze", label: "I freeze when challenged", detail: "My mind goes blank when I am pushed" },
];

const SAMPLE_DRAFT = "A four-day week just makes people happier, so it should be standard.";
const SAMPLE_REPAIR =
  "A four-day week should be standard because a 32-hour schedule held output steady while sick days fell in the Iceland trials.";

type Step = "welcome" | "goal" | "holdback" | "preview";

const STEP_ORDER: Step[] = ["welcome", "goal", "holdback", "preview"];

function previewFor(holdback: HoldbackId | null) {
  switch (holdback) {
    case "rebuttal":
      return {
        headline: (
          <>
            Answer what they <span className="accent">actually</span> said.
          </>
        ),
        number: "3/3",
        unit: "opposing moves answered",
        body: (
          <div className="onb-preview-card">
            <p className="onb-preview-label">Their move</p>
            <p className="onb-preview-quote">&ldquo;A shorter week costs small firms too much to run.&rdquo;</p>
            <p className="onb-preview-label">Your answer</p>
            <p className="onb-preview-answer">
              &ldquo;{SAMPLE_REPAIR}&rdquo;
            </p>
            <p className="onb-preview-label">Sample &middot; not your work</p>
          </div>
        ),
        caption:
          "Every round, the coach checks whether your answer meets the opposing move — not just whether your own point sounds good.",
      };
    case "clarity":
      return {
        headline: (
          <>
            Three rounds. One clear <span className="accent">move</span> each.
          </>
        ),
        number: "3",
        unit: "rounds, one point each",
        body: (
          <div className="onb-preview-card">
            <div className="onb-preview-rounds" aria-hidden="true">
              <span className="onb-preview-round is-on" />
              <span className="onb-preview-round is-on" />
              <span className="onb-preview-round" />
            </div>
            <p className="onb-preview-label">First draft</p>
            <p className="onb-preview-quote">&ldquo;{SAMPLE_DRAFT}&rdquo;</p>
            <p className="onb-preview-label">After one repair</p>
            <p className="onb-preview-answer">&ldquo;{SAMPLE_REPAIR}&rdquo;</p>
            <p className="onb-preview-label">Sample &middot; not your work</p>
          </div>
        ),
        caption:
          "Short rounds keep the case tight. One claim, one reason, one answer at a time — and a prompt that says which move is missing.",
      };
    case "logic":
      return {
        headline: (
          <>
            Find the weak <span className="accent">link</span>.
          </>
        ),
        number: "1",
        unit: "weak link, named",
        body: (
          <div className="onb-preview-card">
            <p className="onb-preview-label">Your argument map</p>
            <div className="onb-preview-chain">
              <span className="onb-chain-node">Claim</span>
              <span className="onb-chain-arrow" aria-hidden="true">→</span>
              <span className="onb-chain-node is-weak">Evidence &middot; missing</span>
              <span className="onb-chain-arrow" aria-hidden="true">→</span>
              <span className="onb-chain-node">Impact</span>
            </div>
            <p className="onb-preview-quote">
              &ldquo;{SAMPLE_DRAFT}&rdquo;
            </p>
            <p className="onb-preview-label">Sample &middot; not your work</p>
          </div>
        ),
        caption:
          "The map shows where a claim leans on nothing — then the one-minute repair asks you to add the missing step.",
      };
    case "freeze":
      return {
        headline: (
          <>
            Four minutes. No timer <span className="accent">on you</span>.
          </>
        ),
        number: `${SPRINT_ESTIMATE_MINUTES}:00`,
        unit: `minutes, ${SPRINT_ROUNDS} rounds`,
        body: (
          <div className="onb-preview-card">
            <div className="onb-preview-rounds" aria-hidden="true">
              <span className="onb-preview-round is-on" />
              <span className="onb-preview-round" />
              <span className="onb-preview-round" />
            </div>
            <p className="onb-preview-label">Round 1 &middot; Make your case</p>
            <p className="onb-preview-quote">
              &ldquo;Answer the opening with one clear claim and the reason it holds.&rdquo;
            </p>
            <p className="onb-preview-label">Take your time &middot; sample prompt</p>
          </div>
        ),
        caption:
          "The opponent opens; you answer in a few sentences. Nothing is timed until you choose a timed mode yourself.",
      };
    case "evidence":
    default:
      return {
        headline: (
          <>
            One line of evidence changes the <span className="accent">case</span>.
          </>
        ),
        number: "1",
        unit: "line of evidence",
        body: (
          <div className="paper-note onb-paper">
            <div className="onb-paper-head">
              <p className="onb-paper-motion">Sample motion</p>
              <span className="onb-paper-tag">Sample &middot; not your work</span>
            </div>
            <p className="onb-paper-draft">&ldquo;{SAMPLE_DRAFT}&rdquo;</p>
            <p className="onb-paper-cue">
              <span aria-hidden="true">↳</span> Give a reason: what shows a shorter week can work?
            </p>
            <p className="onb-paper-rewrite">
              &ldquo;A four-day week should be standard{" "}
              <mark>because a 32-hour schedule held output steady while sick days fell in the Iceland trials</mark>.&rdquo;
            </p>
          </div>
        ),
        caption:
          "Write a claim. The coach names the one move that is missing, then you rewrite it in a minute and see what changed.",
      };
  }
}

export default function GuestOnboarding({
  motionTitle,
  onDone,
}: {
  motionTitle: string;
  onDone: () => void;
}) {
  const [step, setStep] = useState<Step>("welcome");
  const [goal, setGoal] = useState<GoalId | null>(null);
  const [holdback, setHoldback] = useState<HoldbackId | null>(null);
  const stepIndex = STEP_ORDER.indexOf(step);
  const preview = previewFor(holdback);
  const goalLabel = GOALS.find((g) => g.id === goal)?.label ?? null;

  function finish() {
    try {
      window.localStorage.setItem(
        GUEST_ONBOARDING_KEY,
        JSON.stringify({ done: true, goal, holdback, at: new Date().toISOString() }),
      );
    } catch {
      // Storage unavailable — the flow still opens the practice card.
    }
    onDone();
  }

  function back() {
    if (step === "goal") setStep("welcome");
    else if (step === "holdback") setStep("goal");
    else if (step === "preview") setStep("holdback");
  }

  return (
    <div className="onb-shell" data-testid="guest-onboarding">
      <header className="onb-top">
        <Link href="/" className="onb-brand" aria-label="Daily Debate home">
          <Image src="/logo.svg" alt="" width={28} height={28} aria-hidden="true" />
          <span>Daily Debate</span>
        </Link>
        <Link href={SIGN_UP_PATH} className="onb-signin">
          Sign in
        </Link>
      </header>

      <div className="onb-progress" role="img" aria-label={`Step ${stepIndex + 1} of ${STEP_ORDER.length}`}>
        {STEP_ORDER.map((s, i) => (
          <span
            key={s}
            className={`onb-dot${i === stepIndex ? " is-current" : i < stepIndex ? " is-done" : ""}`}
          />
        ))}
      </div>

      <main className="onb-main">
        {step === "welcome" && (
          <section className="onb-step" aria-labelledby="onb-welcome-title">
            <p className="onb-kicker">Daily reasoning practice</p>
            <h1 id="onb-welcome-title" className="onb-title">
              Make your case. Then make it <span className="accent">stronger</span>.
            </h1>
            <div className="paper-note onb-paper" aria-label="Sample margin repair">
              <div className="onb-paper-head">
                <p className="onb-paper-motion">Sample motion</p>
                <span className="onb-paper-tag">Sample &middot; not your work</span>
              </div>
              <p className="onb-paper-draft">&ldquo;{SAMPLE_DRAFT}&rdquo;</p>
              <p className="onb-paper-cue">
                <span aria-hidden="true">↳</span> Give a reason: what shows a shorter week can work?
              </p>
              <p className="onb-paper-rewrite">
                &ldquo;A four-day week should be standard{" "}
                <mark>because a 32-hour schedule held output steady while sick days fell in the Iceland trials</mark>.&rdquo;
              </p>
            </div>
            <p className="onb-sub">
              One short debate a day. One weak move named. One rewrite that fixes it.
            </p>
            <div className="onb-actions">
              <button type="button" className="btn btn-primary onb-primary" onClick={() => setStep("goal")}>
                Get started <span aria-hidden="true">→</span>
              </button>
              <button type="button" className="onb-quiet" onClick={finish}>
                Skip to today&apos;s motion
              </button>
            </div>
          </section>
        )}

        {step === "goal" && (
          <section className="onb-step" aria-labelledby="onb-goal-title">
            <p className="onb-kicker">Question 1 of 2</p>
            <h1 id="onb-goal-title" className="onb-title">
              What do you want to get better at?
            </h1>
            <div className="onb-options" role="group" aria-labelledby="onb-goal-title">
              {GOALS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="onb-option"
                  aria-pressed={goal === option.id}
                  onClick={() => setGoal(option.id)}
                >
                  <strong>{option.label}</strong>
                  <span>{option.detail}</span>
                </button>
              ))}
            </div>
            <div className="onb-actions">
              <button
                type="button"
                className="btn btn-primary onb-primary"
                disabled={!goal}
                onClick={() => setStep("holdback")}
              >
                Continue <span aria-hidden="true">→</span>
              </button>
              <button type="button" className="onb-quiet" onClick={back}>
                Back
              </button>
            </div>
          </section>
        )}

        {step === "holdback" && (
          <section className="onb-step" aria-labelledby="onb-holdback-title">
            <p className="onb-kicker">Question 2 of 2</p>
            <h1 id="onb-holdback-title" className="onb-title">
              What&apos;s holding you back?
            </h1>
            <div className="onb-options" role="group" aria-labelledby="onb-holdback-title">
              {HOLDBACKS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="onb-option"
                  aria-pressed={holdback === option.id}
                  onClick={() => setHoldback(option.id)}
                >
                  <strong>{option.label}</strong>
                  <span>{option.detail}</span>
                </button>
              ))}
            </div>
            <div className="onb-actions">
              <button
                type="button"
                className="btn btn-primary onb-primary"
                disabled={!holdback}
                onClick={() => setStep("preview")}
              >
                Show me how <span aria-hidden="true">→</span>
              </button>
              <button type="button" className="onb-quiet" onClick={back}>
                Back
              </button>
            </div>
          </section>
        )}

        {step === "preview" && (
          <section className="onb-step" aria-labelledby="onb-preview-title">
            <p className="onb-kicker">{goalLabel ? `For: ${goalLabel}` : "How it works"}</p>
            <h1 id="onb-preview-title" className="onb-title">
              {preview.headline}
            </h1>
            <div className="onb-bignum" aria-hidden="true">
              <strong>{preview.number}</strong>
              <span>{preview.unit}</span>
            </div>
            {preview.body}
            <p className="onb-sub">{preview.caption}</p>
            <div className="onb-actions">
              <button type="button" className="btn btn-primary onb-primary" onClick={finish}>
                Try it on today&apos;s motion <span aria-hidden="true">→</span>
              </button>
              <button type="button" className="onb-quiet" onClick={back}>
                Back
              </button>
            </div>
            <p className="sr-only">Today&apos;s motion: {motionTitle}</p>
          </section>
        )}
      </main>
    </div>
  );
}
