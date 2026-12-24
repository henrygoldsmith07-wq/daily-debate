import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/backend/server";
import AccountDataControls from "@/components/AccountDataControls";
import { sharePreview } from "@/lib/sharePreview";

const PRIVACY_DESCRIPTION =
  "What Daily Debate stores, who processes it, and how to export or delete your data (UK GDPR).";

export const metadata: Metadata = {
  title: "Privacy",
  description: PRIVACY_DESCRIPTION,
  ...sharePreview("Privacy · Daily Debate", PRIVACY_DESCRIPTION, "/privacy"),
};

export const dynamic = "force-dynamic";

const PROCESSORS = [
  {
    name: "Neon (Postgres, AWS eu-west-2 London)",
    what: "Primary database. Stores your account, debates, progress, and bounded operational telemetry.",
  },
  {
    name: "Vercel (application hosting)",
    what: "Serves the app at the edge and runs the server routes. Standard request logs only.",
  },
  {
    name: "Free-tier AI providers (UnoRouter, Groq, Cerebras, Google Gemini, NVIDIA, OpenRouter)",
    what:
      "Generate your AI opponent, the finish summary, the daily topic, and PvP verdicts. Debate transcripts and the motion are sent to the first enabled provider that answers, so your content may reach any of them. These are free tiers: the providers may log prompts and, under their own terms, use them to improve their models (Google's free Gemini tier and some free OpenRouter models do). Don't write anything in a debate you would not want a third party to read.",
  },
  {
    name: "Your browser's push service (Google, Apple, Mozilla or Microsoft)",
    what:
      "Only if you turn on reminders. Your browser gives us a push address and keys; we store them and send an encrypted reminder (a fixed title and line of text, nothing you wrote) through the push service your browser uses. Turning reminders off, or deleting your account, deletes them.",
  },
  {
    name: "Your browser's speech service (Google in Chrome, Microsoft in Edge)",
    what:
      "Only if you press Speak instead. Your browser records and transcribes your speech itself, and Chrome and Edge send that audio to their own speech service to do it; we receive only the resulting text, as if you had typed it. We never receive or store audio.",
  },
  {
    name: "classifier.dev (argument-structure classification)",
    what:
      "Disabled by default. If the operator enables `CLASSIFIER_DEV_ENABLED=1`, argument texts (truncated to 4,000 characters) plus the motion title and prompt are sent for rhetorical-role classification. No ids, winners, scores, or political judgements are sent.",
  },
  {
    name: "Resend (transactional email)",
    what: "Sends password-reset emails only. No marketing email exists.",
  },
];

export default async function PrivacyPage() {
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  return (
    <div className="flex flex-1 flex-col bg-[var(--background)]">
      <main tabIndex={-1} id="main" className="mx-auto w-full max-w-2xl px-6 py-12">
        <p className="mb-4 text-xs text-ink3">
          <Link href="/" className="underline underline-offset-4 hover:text-ink2">
            ← Daily Debate
          </Link>
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">Privacy</h1>
        <p className="mt-2 text-sm text-ink3">
          Last updated 2026-12-23. This is a UK-GDPR-oriented notice for a small self-hosted service operated from
          the UK. It states what is actually stored and who processes it — nothing more.
        </p>

        <section className="mt-8 space-y-3 text-sm leading-6">
          <h2 className="text-lg font-semibold">What we store</h2>
          <ul className="list-disc space-y-2 pl-5 text-ink2">
            <li>
              <strong>Account:</strong> your email address and a salted password hash. Nothing else identifies you.
            </li>
            <li>
              <strong>Debate content:</strong> the messages you write, the AI replies, scores computed from observable
              features, coaching notes, and PvP match state. Needed to run the loop you asked for.
            </li>
            <li>
              <strong>Progress:</strong> skill points, streaks, repairs, drills, and allowlisted funnel events (no free
              text, no device or cross-site identifiers).
            </li>
            <li>
              <strong>Push reminders (optional):</strong> your browser&apos;s push address and keys, and for each
              reminder sent, its kind (streak or waiting repair), when it was sent and whether it was opened.
            </li>
            <li>
              <strong>School or club enquiry (optional):</strong> if you send the enquiry form on the{" "}
              <Link href="/schools" className="underline underline-offset-4 hover:text-ink2">
                schools page
              </Link>
              , we store the name, role, school or club, email address, group size and message you enter, to reply to
              you.
              We do not use it for marketing; reply to our email to have it removed.
            </li>
            <li>
              <strong>Operational telemetry:</strong> <code>ai_call_log</code> records operation, model, token counts,
              latency, outcome, and provider-reported cost — never prompt or response content, never raw provider
              error text.
            </li>
            <li>
              <strong>Guest practice</strong> is not stored server-side. With the live AI opponent, the transcript of
              that practice is sent to an AI provider (below) only to write the opponent&apos;s next move, and is not
              kept by us. The guided case never leaves your device. Rate limits key on your IP address for 24 hours,
              and we keep only a daily count of guest debates started and finished — no text, no identifier.
            </li>
          </ul>
        </section>

        <section className="mt-8 space-y-3 text-sm leading-6">
          <h2 className="text-lg font-semibold">Who processes it</h2>
          <ul className="list-disc space-y-2 pl-5 text-ink2">
            {PROCESSORS.map((processor) => (
              <li key={processor.name}>
                <strong>{processor.name}</strong> — {processor.what}
              </li>
            ))}
          </ul>
          <p className="text-ink3">
            There are no advertising networks, session-replay tools, or cross-site analytics. Product analytics live
            in our own database. Sending debate content to an AI provider is how the product works; it is the only
            place content leaves the service.
          </p>
        </section>

        <section className="mt-8 space-y-3 text-sm leading-6">
          <h2 className="text-lg font-semibold">Why, and your rights</h2>
          <p className="text-ink2">
            Legal basis: performance of the contract (running debates and progress you request) and legitimate
            interests (abuse prevention via rate limits, and replying to school or club enquiries). Under UK GDPR you can request a copy of your data, correct
            it, erase it, restrict or object to processing, and complain to the ICO. Erasure and export are
            self-service below; other requests can be made to the contact address published in the project&apos;s
            GitHub repository About section.
          </p>
        </section>

        <section className="mt-8 space-y-3 text-sm leading-6">
          <h2 className="text-lg font-semibold">Your data</h2>
          <p className="text-ink2">
            Export produces a JSON file of everything above. Deletion is immediate and irreversible: it removes your
            account, debates, events, progress, your PvP matches <em>(including shared matches — the other
            player&apos;s copy of a two-party record cannot outlive your account)</em>, invites that name you, and
            your corpus contributions together with any ratings left on them. Operational telemetry with no personal
            identifiers (model/cost/latency logs, aggregate funnel counts) is kept because it cannot be linked back
            to you.
          </p>
          <AccountDataControls signedIn={!!user} email={user?.email ?? null} />
        </section>

        <p className="mt-10 text-xs text-ink3">
          Questions about this notice: use the contact address in the project&apos;s GitHub About section.
        </p>
      </main>
    </div>
  );
}
