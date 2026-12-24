import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getTodayTopic } from "@/lib/dailyTopic";
import { isDatabaseConfigured } from "@/lib/backend/env";
import { SPRINT_ESTIMATE_MINUTES, SPRINT_ROUNDS } from "@/lib/sprint";
import { SKILL_DIMENSIONS, SKILL_ORDER } from "@/lib/skillTaxonomy";
import { siteOrigin } from "@/lib/siteOrigin";
import SchoolEnquiryForm from "@/components/SchoolEnquiryForm";
import CopyMotionButton from "@/components/CopyMotionButton";
import LegalLinks from "@/components/LegalLinks";

// The buyer-facing page for schools and debate clubs. Every claim here is
// taken from the product itself (docs/status.md, docs/product.md, the privacy
// notice and the guest home): free today, no paid plan yet, no teacher
// dashboard yet, and the AI judge has not passed its quality gates. The
// signature move is "Today's board": today's real motion, read from the same
// source as the app, written up as the board at the front of a classroom.

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "For schools and debate clubs",
  description: `A ${SPRINT_ESTIMATE_MINUTES}-minute daily reasoning starter for a class or debate club: one motion, ${SPRINT_ROUNDS} rounds against an AI opponent, one weakness to fix, and a later debate that checks the fix stuck. Free to try, no account needed.`,
  alternates: { canonical: "/schools" },
};

// The FAQ is rendered on the page and reused verbatim in the FAQPage
// structured data below, so the markup search engines read can never say
// something the visible page does not.
const SCHOOLS_FAQ = [
  {
    question: "Do students need an account?",
    answer:
      "No. Guest practice works without one. An account keeps progress between days, keeps a history and follows the same skill across debates.",
  },
  {
    question: "What devices does it work on?",
    answer: "It runs in the browser on phones, tablets and laptops. Each student practises on their own device.",
  },
  {
    question: "How long does it take?",
    answer: `About ${SPRINT_ESTIMATE_MINUTES} minutes for the three-round sprint, plus a one-minute rewrite to fix the weakness it names.`,
  },
  {
    question: "Can I see what my students wrote?",
    answer:
      "Not yet — there is no teacher dashboard. Each student sees their own history and progress, and can share a spoiler-free result card that never includes their writing.",
  },
  {
    question: "Is the judging accurate?",
    answer:
      "Not proven yet. The AI judge is benchmarked against published quality gates and does not pass them, so results are labelled practice feedback, never a measurement of ability.",
  },
] as const;

export default async function SchoolsPage() {
  const topic = await getTodayTopic();
  const enquiriesOpen = isDatabaseConfigured();
  const origin = siteOrigin();
  const structuredData = [
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: SCHOOLS_FAQ.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer },
      })),
    },
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "Daily Debate",
      applicationCategory: "EducationalApplication",
      operatingSystem: "Web browser",
      url: `${origin}/schools`,
      description: `A ${SPRINT_ESTIMATE_MINUTES}-minute daily reasoning starter for a class or debate club: one motion, ${SPRINT_ROUNDS} rounds against an AI opponent, one weakness to fix, and a later debate that checks the fix stuck.`,
      offers: { "@type": "Offer", price: "0", priceCurrency: "GBP" },
    },
  ];
  const shareSubject = "Daily Debate for schools and debate clubs";
  const shareBody = `A four-minute daily reasoning starter for a class or debate club: one motion, three rounds against an AI opponent, one weakness to fix, and a later debate that checks the fix stuck. ${origin}/schools`;

  return (
    <div className="schools-page">
      <script type="application/ld+json">{JSON.stringify(structuredData)}</script>
      <header className="schools-topbar">
        <Link href="/" className="home-brand-lockup" aria-label="Daily Debate home">
          <Image src="/logo.svg" alt="" width={30} height={30} className="rounded-lg" aria-hidden="true" />
          <span className="home-brand-copy">
            <span className="block text-sm font-semibold tracking-tight">Daily Debate</span>
            <span className="block text-xs uppercase tracking-[0.16em] text-ink3">Think in public</span>
          </span>
        </Link>
        <nav className="schools-topbar-links" aria-label="Account">
          <Link href="/" className="btn btn-secondary px-3 py-1.5 text-xs">
            Try today&apos;s motion
          </Link>
          <Link href="/login" className="btn btn-secondary px-3 py-1.5 text-xs">
            Sign in
          </Link>
        </nav>
      </header>

      <main tabIndex={-1} id="main" className="schools-main">
        <section className="schools-hero" aria-labelledby="schools-title">
          <h1 id="schools-title">A four-minute reasoning starter for your class or club.</h1>
          <p className="schools-hero-copy">
            Every student argues the same daily motion against an AI opponent, gets one weakness to fix, and a later
            debate checks whether the fix stuck.
          </p>
          <div className="schools-hero-actions">
            <Link href="/" className="btn btn-primary px-4 py-3 text-sm">
              Try today&apos;s motion
            </Link>
            <a href="#enquiry" className="schools-quiet-link">
              Ask about using it with a class or club
            </a>
          </div>
          <p className="schools-hero-note">Free to use. No account needed to try. No card, no ads, no marketing email.</p>
        </section>

        <section className="schools-board" aria-labelledby="schools-board-title" data-testid="schools-board">
          <div className="schools-board-head">
            <span className="schools-board-label">Today&apos;s board</span>
            <span className="schools-board-meta">
              {topic.category ? `${topic.category} · ` : ""}
              {SPRINT_ROUNDS} rounds · about {SPRINT_ESTIMATE_MINUTES} minutes
            </span>
          </div>
          <h2 id="schools-board-title" className="schools-board-motion">
            {topic.title}
          </h2>
          <p className="schools-board-prompt">{topic.prompt}</p>
          <ol className="schools-board-steps" aria-label="The daily loop">
            <li>
              <span className="schools-board-step-n" aria-hidden="true">
                1
              </span>
              <span>
                <strong>Debate.</strong> Three rounds against the AI opponent.
              </span>
            </li>
            <li>
              <span className="schools-board-step-n" aria-hidden="true">
                2
              </span>
              <span>
                <strong>One weakness.</strong> The result names one move to fix.
              </span>
            </li>
            <li>
              <span className="schools-board-step-n" aria-hidden="true">
                3
              </span>
              <span>
                <strong>Repair.</strong> Rewrite that move in a minute.
              </span>
            </li>
            <li>
              <span className="schools-board-step-n" aria-hidden="true">
                4
              </span>
              <span>
                <strong>Retest.</strong> A later debate checks whether the fix stuck.
              </span>
            </li>
          </ol>
          <div className="schools-board-actions">
            <Link href="/" className="schools-board-cta">
              Start today&apos;s debate <span aria-hidden="true">→</span>
            </Link>
            <CopyMotionButton motion={topic.title} />
          </div>
        </section>

        <section className="schools-section" aria-labelledby="schools-how">
          <h2 id="schools-how">How a session runs</h2>
          <ol className="schools-steps">
            <li>
              <h3>Everyone gets the same motion</h3>
              <p>One motion a day. Students pick a side or let it pick for them.</p>
            </li>
            <li>
              <h3>Three rounds against the AI opponent</h3>
              <p>
                Students answer in a few sentences. Guest practice needs no account and takes about{" "}
                {SPRINT_ESTIMATE_MINUTES} minutes.
              </p>
            </li>
            <li>
              <h3>One weakness, not a report card</h3>
              <p>The result leads with one thing the student did well and the one move to fix.</p>
            </li>
            <li>
              <h3>Fix it now, prove it later</h3>
              <p>
                A one-minute rewrite of that move. A later debate on a different motion checks whether the fix stuck.
              </p>
            </li>
          </ol>
        </section>

        <section className="schools-section" aria-labelledby="schools-lesson">
          <h2 id="schools-lesson">Run it in your next lesson</h2>
          <ol className="schools-steps">
            <li>
              <h3>0–2 min · Put the motion in front of the class</h3>
              <p>
                Project Today&apos;s board above, or read the motion aloud. Students pick a side or let the app pick
                for them.
              </p>
            </li>
            <li>
              <h3>2–6 min · Three rounds on their own device</h3>
              <p>
                Students open this site on a phone, tablet or laptop and answer in a few sentences. No accounts, no
                setup.
              </p>
            </li>
            <li>
              <h3>6–8 min · Pairs compare the one move to fix</h3>
              <p>
                Each result names one thing the student did well and one weakness to repair. Pairs read each
                other&apos;s and say what they would change.
              </p>
            </li>
            <li>
              <h3>8–10 min · Two volunteers read their repaired move</h3>
              <p>The class hears what changed in the rewrite — the same move, with the reasoning made visible.</p>
            </li>
          </ol>
        </section>

        <section className="schools-section" aria-labelledby="schools-get">
          <h2 id="schools-get">What students get</h2>
          <div className="schools-grid">
            <article className="surface-card schools-card">
              <h3>Free accounts that keep progress</h3>
              <p>
                Streak, skill scores and the weakness a student is working on carry over from one day to the next
                instead of resetting.
              </p>
            </article>
            <article className="surface-card schools-card">
              <h3>Seven reasoning skills</h3>
              <p>
                The full product coaches {SKILL_ORDER.map((key) => SKILL_DIMENSIONS[key].label).join(", ")}. Guest
                practice checks five of the moves behind them.
              </p>
            </article>
            <article className="surface-card schools-card">
              <h3>A spoiler-free share card</h3>
              <p>
                Students can share the day number, their side and one square per round — never a word they wrote.
              </p>
            </article>
            <article className="surface-card schools-card">
              <h3>Honest limits</h3>
              <p>
                The AI judge has not passed its quality gates yet, so results are labelled practice feedback, not
                scores or ratings of ability. Skill trends are early and unvalidated.
              </p>
              <p>
                The evidence is public:{" "}
                <Link href="/benchmark" className="underline underline-offset-2 hover:text-ink2">
                  the judge benchmark
                </Link>{" "}
                and{" "}
                <Link href="/research" className="underline underline-offset-2 hover:text-ink2">
                  how the judges are validated
                </Link>
                .
              </p>
            </article>
          </div>
        </section>

        <section className="schools-section" aria-labelledby="schools-cost">
          <h2 id="schools-cost">What it costs</h2>
          <div className="surface-card schools-cost-card">
            <p className="schools-cost-line">
              <strong>Free today.</strong> Guest practice needs no account, and accounts for students and teachers are
              free.
            </p>
            <p>
              There is no paid plan yet. A teacher dashboard — a class roster, assigned motions, a progress export — is
              not built yet. If your school or club wants that, send an enquiry below and we will reply about what is
              possible.
            </p>
            <p className="text-xs leading-5 text-ink3">No card, no ads, no marketing email.</p>
          </div>
        </section>

        <section className="schools-section" aria-labelledby="schools-privacy">
          <h2 id="schools-privacy">Privacy and safeguarding</h2>
          <ul className="schools-facts">
            <li>
              <strong>Guest practice:</strong> the guided case never leaves the device. With the live AI opponent, the
              transcript is sent to a free-tier AI provider only to write the opponent&apos;s replies, and is not kept
              by us.
            </li>
            <li>
              <strong>Accounts:</strong> an email address and a salted password hash, plus the debates and progress
              needed to run the loop. No ads, no third-party analytics, no cross-site trackers.
            </li>
            <li>
              <strong>AI providers:</strong> free-tier providers may log prompts under their own terms, so students
              should not write anything they would not want a third party to read.
            </li>
            <li>
              <strong>Control:</strong> students can export or delete their data themselves from the{" "}
              <Link href="/privacy" className="underline underline-offset-2 hover:text-ink2">
                privacy page
              </Link>
              .
            </li>
          </ul>
        </section>

        <section className="schools-section" aria-labelledby="schools-faq">
          <h2 id="schools-faq">Questions a teacher or coach asks</h2>
          <div className="schools-faq">
            {SCHOOLS_FAQ.map((item) => (
              <details key={item.question} className="surface-card schools-faq-item">
                <summary>{item.question}</summary>
                <p>{item.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="schools-section schools-enquiry" id="enquiry" aria-labelledby="schools-enquiry-title">
          <h2 id="schools-enquiry-title">Tell us about your class or club</h2>
          <p className="schools-enquiry-copy">
            Want to use Daily Debate with a group, or want a class dashboard that does not exist yet? Tell us who you
            are and what you have in mind. We store what you enter here to reply to your enquiry.
          </p>
          {enquiriesOpen ? (
            <SchoolEnquiryForm />
          ) : (
            <p className="surface-card p-5 text-sm text-ink2" role="status" data-testid="school-enquiry-unavailable">
              The enquiry form is temporarily unavailable. Please try again later.
            </p>
          )}
        </section>
      </main>

      <footer className="schools-footer">
        <Link href="/" className="underline underline-offset-2 hover:text-ink2">
          Daily Debate
        </Link>
        <span aria-hidden="true"> · </span>
        <Link href="/login?mode=signup" className="underline underline-offset-2 hover:text-ink2">
          Create a free account
        </Link>
        <span aria-hidden="true"> · </span>
        <a
          href={`mailto:?subject=${encodeURIComponent(shareSubject)}&body=${encodeURIComponent(shareBody)}`}
          className="underline underline-offset-2 hover:text-ink2"
        >
          Share with a colleague
        </a>
        <span aria-hidden="true"> · </span>
        <LegalLinks className="text-xs text-ink3" />
      </footer>
    </div>
  );
}
