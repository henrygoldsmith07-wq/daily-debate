import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function source(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

describe("final UI detail guards", () => {
  it("does not wrap score buttons in a label that would name the first button", () => {
    const s = source("src/components/RateForm.tsx");
    expect(s).not.toContain("<label key={dim}");
    expect(s).toContain("<div key={dim}");
  });

  it("exposes the compact level progress and DNA score explanation as text", () => {
    expect(source("src/components/AppShell.tsx")).toContain(
      '<span className="sr-only">, {pointsIntoLevel(points)} of {POINTS_PER_LEVEL} toward level {level}</span>',
    );
    expect(source("src/components/ArgumentDnaView.tsx")).toContain(
      '<span className="sr-only">Length-normalised debate score: </span>',
    );
  });

  it("conveys the per-round marks in the shared-result image label", () => {
    expect(source("src/lib/shareCard.ts")).toContain('{ mark: "none", label: "nothing to answer" }');
    const s = source("src/app/s/page.tsx");
    expect(s).toContain("One square per round:");
    expect(s).toContain("card.marks.map((mark, i)");
    expect(s).toContain("MARK_LEGEND.find((item) => item.mark === mark)?.label");
  });

  it("does not make per-keystroke character counters live regions", () => {
    for (const [file, id] of [
      ["src/components/GuestArena.tsx", "guest-repair-count"],
      ["src/components/GuestArena.tsx", "guest-retest-count"],
      ["src/components/ArgumentRepair.tsx", "repair-draft-count"],
    ]) {
      const s = source(file);
      const at = s.indexOf(`id="${id}"`);
      expect(at).toBeGreaterThan(-1);
      const tag = s.slice(s.lastIndexOf("<", at), s.indexOf(">", at) + 1);
      expect(tag).not.toContain("aria-live");
    }
    // Threshold readiness is still announced through a separate two-state region.
    expect(source("src/components/GuestArena.tsx")).toContain(
      '<span className="sr-only" role="status">{repair.trim().length >= 12 ? "Ready to submit." : ""}</span>',
    );
    expect(source("src/components/ArgumentRepair.tsx")).toContain(
      '<span className="sr-only" role="status">{draft.trim().length >= 10 ? "Ready to submit." : ""}</span>',
    );
  });

  it("keeps the guest privacy disclosure free of duplicated clauses", () => {
    const s = source("src/components/GuestArena.tsx");
    expect(s).not.toContain("may log them: your answers go to");
    expect(s).toContain("An AI provider receives your answers for replies and may log them. Practice is saved only in this browser tab.");
  });

  it("moves focus to the deletion confirmation field", () => {
    const s = source("src/components/AccountDataControls.tsx");
    expect(s).toContain("confirmRef.current?.focus()");
    expect(s).toContain("ref={confirmRef}");
  });

  it("announces feedback confirmation and keeps focus on matchmaking start", () => {
    expect(source("src/components/debate/DebateResultCard.tsx")).toContain(
      '<p role="status" className="text-xs text-ink3" data-testid="weakness-feedback-thanks">',
    );
    const lobby = source("src/components/PvpLobby.tsx");
    expect(lobby).toContain("searchStatusRef.current?.focus()");
    expect(lobby).toContain('ref={searchStatusRef} tabIndex={-1} role="status"');
  });

  it("gives the PvP room and password-reset screens one document heading", () => {
    expect(source("src/components/PvpRoom.tsx")).toContain(
      '<h1 className="text-lg font-semibold tracking-tight text-ink">{topic.title}</h1>',
    );
    // The shared front door owns the page's single h1 (the wordmark); each
    // threshold form carries only its own section heading.
    const shell = source("src/components/FrontDoor.tsx");
    expect(shell).toContain('<h1 className="login-wordmark">Daily Debate</h1>');
    expect(shell.match(/<h1/g)).toHaveLength(1);
    for (const f of [
      "src/app/login/forgot-password/ForgotPasswordForm.tsx",
      "src/app/login/reset-password/ResetPasswordForm.tsx",
    ]) {
      const s = source(f);
      expect(s).not.toMatch(/<h1/g);
      expect(s).toContain('<h2 className="login-form-title">');
    }
  });

  it("announces password-reset success panels", () => {
    for (const f of [
      "src/app/login/forgot-password/ForgotPasswordForm.tsx",
      "src/app/login/reset-password/ResetPasswordForm.tsx",
    ]) {
      const s = source(f);
      expect(s).toMatch(/role="status" className="login-form login-form-success"/);
    }
  });

  it("sets quoted passages, extracted claims and explore excerpts in the house serif", () => {
    const css = source("src/app/globals.css");
    const quoted = css.slice(css.indexOf(".quoted-text {"), css.indexOf(".room-note {"));
    expect(quoted).toContain("Georgia");
    expect(quoted).toContain("font-size: 0.85rem");
    // The evidence passage is a source's exact words, not italic emphasis.
    const topic = source("src/components/TopicCard.tsx");
    expect(topic).toContain('<dd className="quoted-text">“{card.passage}”</dd>');
    expect(topic).not.toContain('className="italic leading-relaxed"');
    // Extracted claim sentences and opening-argument excerpts are the
    // debaters' words: serif body, sans tags and chrome around them.
    const today = source("src/app/today.css");
    for (const cls of [".claims-text", ".explore-side-excerpt"]) {
      const rule = today.slice(today.indexOf(cls), today.indexOf("}", today.indexOf(cls)));
      expect(rule).toContain("Georgia");
      expect(rule).toContain("font-size: 0.85rem");
    }
  });

  it("quotes the stored drill attempt on every drill receipt", () => {
    // "Observed in this draft" must show the draft: the learner's practice
    // words are the artifact, set in the house learner plate like every
    // other surface sets exact words.
    const home = source("src/app/page.tsx");
    expect(home).toContain("attemptText: openDrillRow.attemptText");
    const receipt = home.slice(home.indexOf('data-testid="drill-feedback"'));
    expect(receipt).toContain('data-testid="drill-attempt-quote"');
    expect(receipt).toContain("room-quote room-quote-learner");
    expect(receipt).toContain("{drillFeedback.attemptText}");
    const coach = source("src/components/CoachToday.tsx");
    expect(coach).toContain("attempt_text: string | null");
    expect(coach).toContain("{assignment.attempt_text}");
    expect(coach).toContain("{attemptText}");
    const inline = source("src/components/InlineDrillAttempt.tsx");
    expect(inline).toContain('data-testid="drill-attempt-quote"');
    expect(inline).toContain("room-quote room-quote-learner");
    // The submitted text is kept for the quote, not cleared on success.
    expect(coach).not.toContain('setAttemptText("")');
    expect(inline).not.toContain('setText("")');
  });

  it("lets history record names wrap instead of ellipsizing them", () => {
    // Primary names wrap, they never ellipsis: the motion title is the name of
    // the record, and a truncated title hides the record on a phone.
    const s = source("src/app/history/page.tsx");
    expect(s).not.toContain("truncate font-medium");
    expect(s).toContain('<span className="font-medium leading-snug">{topicTitles.get(d.topic_id) ?? "Daily topic"}</span>');
    expect(s).toContain('<span className="font-medium leading-snug">{topicTitles.get(m.topic_id) ?? "Daily topic"}</span>');
  });

  it("announces copy outcome and search/vote state changes", () => {
    const lobby = source("src/components/PvpLobby.tsx");
    expect(lobby).toContain('setCopyState("copied")');
    expect(lobby).toContain('setCopyState("failed")');
    expect(lobby).toContain("Link copied");
    expect(lobby).toContain('<span role="status" className="text-xs text-ink3">');
    expect(lobby).toContain('ref={searchStatusRef} tabIndex={-1} role="status" className="flex flex-col items-center gap-4">');
    expect(source("src/components/ExploreVote.tsx")).toContain('<div className="explore-vote-result" role="status">');
  });

  it("shows the DNA graph's own words in full and lets record names wrap", () => {
    // The graph preview promises "see the argument, not just the number": the
    // node text is the debater's own words, so it is never sliced or clamped,
    // and the recent-debate topic title wraps like the history rows do.
    const view = source("src/components/ArgumentDnaView.tsx");
    expect(view).not.toContain("text.slice(0, 71)");
    expect(view).not.toContain("text.length > 74");
    const css = source("src/app/globals.css");
    const stepAt = css.indexOf(".dna-graph-step p {");
    const stepRule = css.slice(stepAt, css.indexOf("}", stepAt));
    expect(stepRule).not.toContain("line-clamp");
    expect(stepRule).not.toContain("overflow: hidden");
    const topicAt = css.indexOf(".dna-recent-topic strong {");
    const topicRule = css.slice(topicAt, css.indexOf("}", topicAt));
    expect(topicRule).not.toContain("ellipsis");
    expect(topicRule).not.toContain("nowrap");
  });

  it("sets the blind-rate transcript in the house serif quotation", () => {
    // The transcript is both sides' exact words — the artifact under rating —
    // so it carries the house quote treatment, not a generic code-block look.
    const s = source("src/components/RateForm.tsx");
    const pre = s.match(/<pre className="([^"]*)"/);
    expect(pre).not.toBeNull();
    expect(pre![1]).toContain("quoted-text");
    expect(pre![1]).not.toContain("text-sm");
  });

  it("keeps progress sparklines on an honest zero-baseline axis", () => {
    // A locally zoomed floor made small movements look larger than the stored
    // change; the DNA timeline records the same rule for its chart.
    const s = source("src/app/progress/page.tsx");
    const spark = s.slice(s.indexOf("function Sparkline"), s.indexOf("export default"));
    expect(spark).toContain("const min = 0;");
    expect(spark).not.toContain("Math.min(...pts)");
    expect(spark).toContain("pctLike ? 1 : Math.max(...pts, 1)");
    expect(s).toContain("pctLike={PCT_LIKE.has(k)}");
  });

  it("lets the leaderboard table scroll and long names wrap instead of clipping", () => {
    // At phone width the table overflowed its card and overflow-hidden cut the
    // Streak and Points columns off with no way to read them. Every other
    // table in the app wraps in overflow-x-auto; primary names wrap.
    const s = source("src/app/leaderboard/page.tsx");
    expect(s).toContain("surface-card overflow-x-auto");
    expect(s).not.toContain("surface-card overflow-hidden");
    expect(s).toContain("[overflow-wrap:anywhere]");
  });

  it("confirms a completed share on every route, not only the clipboard", () => {
    // The native share sheet used to return without any in-app confirmation:
    // the status line stayed empty and a stale "Copied" message could survive
    // a later sheet share. Every completed share now sets its own state.
    const s = source("src/components/ShareResultButton.tsx");
    expect(s).toContain('"idle" | "copied" | "shared" | "failed"');
    const sheetPath = s.slice(s.indexOf("await navigator.share(payload)"), s.indexOf("await navigator.clipboard"));
    expect(sheetPath).toContain('setState("shared")');
    expect(s).toContain('state === "shared" ? "Shared."');
    // The confirmation is announced, not only shown.
    expect(s).toContain('aria-live="polite"');
  });

  it("keeps crawler rules honest: public pages listed, admin and API kept out", () => {
    // Step 14 search visibility: a sitemap that lists only the pages that
    // return 200 signed out (verified live; /motions and /leaderboard 307 to
    // the auth wall and are deliberately absent), robots rules that keep the
    // API and admin consoles out, and noindex on the auth walls and admin
    // surfaces. No invented per-page dates.
    const sitemap = source("src/app/sitemap.ts");
    for (const path of ['"/"', '"/metrics"', '"/research"', '"/benchmark"', '"/explore"', '"/privacy"', '"/terms"']) {
      expect(sitemap).toContain(path);
    }
    expect(sitemap).not.toContain("lastModified:");
    expect(sitemap).not.toContain('"/login"');
    expect(sitemap).not.toContain('"/motions"');
    expect(sitemap).not.toContain('"/leaderboard"');
    expect(sitemap).not.toContain('"/corpus-admin"');

    const robots = source("src/app/robots.ts");
    expect(robots).toContain('"/api/"');
    expect(robots).toContain('"/corpus-admin"');
    expect(robots).toContain("sitemap");

    for (const page of ["login", "political-identifier", "corpus-admin", "analytics", "ops-health", "shadow-validation"]) {
      expect(source(`src/app/${page}/page.tsx`)).toContain("index: false");
    }
  });

  it("shows an honest unavailable state when the corpus database is unreachable", () => {
    // The metrics page used to crash to the generic error boundary when the
    // corpus database could not be reached. Trust surfaces never crash and
    // never show zeros that read as measured.
    const page = source("src/app/metrics/page.tsx");
    expect(page).toContain("loadPublicCorpusMetrics().catch(() => null)");
    expect(page).toContain("Metrics are temporarily unavailable");
    expect(page).toContain('role="status"');
    const api = source("src/app/api/corpus/metrics/route.ts");
    expect(api).toContain("loadPublicCorpusMetrics().catch(() => null)");
    expect(api).toContain("status: 503");
  });

  it("keeps the guest Start button above the fold on short desktop windows", () => {
    // Measured 2026-12-18 at 1280px wide: without this tier the button
    // bottom sat at 676px, below a 640px fold on laptop-height windows.
    // The phone height tiers already exist; this pins their desktop equal.
    const css = source("src/app/globals.css");
    const at = css.indexOf("@media (min-width: 900px) and (max-height: 700px) {");
    expect(at).toBeGreaterThan(-1);
    const block = css.slice(at, css.indexOf("\n}", at));
    expect(block).toContain(".guest-onboarding .home-motion-body { padding: 0.75rem 1rem 1rem; gap: 0.55rem; }");
    expect(block).toContain(".guest-onboarding .side-split-half { min-height: 60px; }");
    expect(block).toContain(".guest-onboarding .home-start-block { gap: 0.55rem; }");
  });

  it("keeps long guest motion titles readable on short desktop windows", () => {
    // A real fallback title measured 670px at 1280x640 with the compact tier.
    // The smaller title brings Start to 611px without hiding any title words.
    const css = source("src/app/globals.css");
    const at = css.indexOf("@media (min-width: 900px) and (max-height: 760px) {");
    expect(at).toBeGreaterThan(-1);
    const block = css.slice(at, css.indexOf("\n}", at));
    expect(block).toContain(".guest-onboarding .home-motion-title {");
    expect(block).toContain("font-size: 1.18rem;");
    expect(block).toContain("line-height: 1.22;");
    expect(block).not.toContain("line-clamp");
    expect(block).not.toContain("overflow: hidden");
  });

  it("keeps the guest Start button above very short desktop folds", () => {
    // Measured 2026-12-19 at 1280x600, 1366x600 and 1024x600 with the longest
    // real fallback title (113 chars, three lines): the button bottom sat at
    // 611px, 11px below the fold. The spacing-only tier brings it to 587px.
    // No words hidden, no target under 44px; windows 625px and taller and all
    // phone widths measured byte-identical before and after.
    const css = source("src/app/globals.css");
    const at = css.indexOf("@media (min-width: 900px) and (max-height: 620px) {");
    expect(at).toBeGreaterThan(-1);
    const block = css.slice(at, css.indexOf("\n}", at));
    expect(block).toContain(".guest-onboarding .home-motion-body { gap: 0.45rem; }");
    expect(block).toContain(".guest-onboarding .side-split-half { padding-top: 0.5rem; padding-bottom: 0.5rem; }");
    expect(block).toContain(".guest-onboarding .home-start-block { gap: 0.35rem; }");
    expect(block).not.toContain("line-clamp");
    expect(block).not.toContain("display: none");
    expect(block).not.toContain("overflow: hidden");
  });

  it("keeps the full guest motion readable on phones and Start reachable on very short screens", () => {
    const css = source("src/app/globals.css");
    for (const query of [
      "@media (max-width: 899px) and (max-height: 900px) {",
      "@media (max-width: 899px) and (max-height: 760px) {",
    ]) {
      const at = css.indexOf(query);
      expect(at).toBeGreaterThan(-1);
      const block = css.slice(at, css.indexOf("\n}", at));
      const titleAt = block.indexOf(".guest-onboarding .home-motion-title");
      expect(titleAt).toBeGreaterThan(-1);
      const titleRule = block.slice(titleAt, block.indexOf("}", titleAt));
      expect(titleRule).not.toContain("line-clamp");
      expect(titleRule).not.toContain("overflow: hidden");
    }

    const at = css.indexOf("@media (max-width: 899px) and (max-height: 600px) {");
    expect(at).toBeGreaterThan(-1);
    const block = css.slice(at, css.indexOf("\n}", at));
    expect(block).toContain(".guest-welcome h1");
    expect(block).toContain(".guest-onboarding .home-motion-title { font-size: 1rem; line-height: 1.12; }");
    expect(block).toContain(".guest-onboarding .home-start-block { gap: 0.35rem; }");
  });

  it("keeps overlong guest motions in a focused native disclosure", () => {
    const css = source("src/app/globals.css");
    const summaryAt = css.indexOf(".home-motion-disclosure-summary {");
    expect(summaryAt).toBeGreaterThan(-1);
    const summaryRule = css.slice(summaryAt, css.indexOf("}", summaryAt));
    expect(summaryRule).toContain("min-height: 44px");
    expect(css).toContain(".home-motion-disclosure-summary:focus-visible { outline: 2px solid var(--speak); outline-offset: 2px; }");
    expect(css).toContain(".guest-onboarding .home-motion-disclosure-preview { display: -webkit-box; width: 100%; -webkit-line-clamp: 1;");
    const fullAt = css.indexOf(".home-motion-disclosure-full {");
    expect(fullAt).toBeGreaterThan(-1);
    const fullRule = css.slice(fullAt, css.indexOf("}", fullAt));
    expect(fullRule).not.toContain("line-clamp");
    expect(fullRule).not.toContain("overflow: hidden");
    expect(css).toContain(".home-motion-disclosure[open] .home-motion-disclosure-preview");
    expect(css).toContain(".guest-onboarding .home-motion-card-has-disclosure .home-motion-body { gap: 0.1rem; }");

    const component = source("src/components/GuestArena.tsx");
    expect(component).toContain('<details className="home-motion-disclosure" data-testid="guest-motion-disclosure">');
    expect(component).toContain('<summary className="home-motion-disclosure-summary">');
  });
});
