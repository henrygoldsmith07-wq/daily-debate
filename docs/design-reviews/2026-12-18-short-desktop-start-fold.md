# 2026-12-18 — guest Start button below the fold on short desktop windows

Routine run (Continuous specific design improvements, scheduled 20:33). Read the
agent profile, repo AGENTS.md/README, git status, the existing design-review
notes and the local skill "Specific, not generic website design" revision 34.
The accumulated uncommitted diff was preserved; nothing staged, committed,
pushed or deployed.

## Reference and competitors consulted

- https://inspicado.com — opened in the browser: deliberately offline
  ("temporarily offline because of heavy bot traffic … we'll be back"), so no
  product screens to study. Access limit recorded; this time it is a deliberate
  offline page, not a 503.
- https://debagle.com — inspected live: ranked 1v1 three-minute video debates
  with assigned For/Against sides, a published-arithmetic 0–100 AI scoreline
  and account-free practice tools. Idea noted (published scoring arithmetic);
  Daily Debate already publishes its validation honestly. Nothing copied.
- https://www.argufight.com — inspected live: AI-judged challenges, a
  "test a take in 60 seconds" entry and ELO rankings. A 60-second variant would
  add a surface, which docs/roadmap.md parks; not implemented.
- Web search for Kialo alternatives (Symbai, Kialo Edu, PublicForumAI,
  Practice Debate, VoxArena, Debatable) — lead list only, not inspected one by
  one this round; coverage is not exhaustive.
- Kialo (kialo.com) remains the secured reference from the earlier pass.

## Finding (measured)

The guest landing keeps Start above the fold on phones through height-tier
media queries (`max-width: 899px` and `max-height: 900px/760px` in
`src/app/globals.css`) but had no desktop equivalent. Measured on the live
production build (127.0.0.1:4225, current uncommitted tree) with Playwright at
1280px wide: the "Start a free practice" button bottom sat at 676px regardless
of viewport height — 36px below a 640px fold, 51px below a 625px fold
(1366x768 laptop inner height) and 9px below 667px. The primary action of the
core guest loop was mostly hidden on common laptop windows.

## Implemented

One scoped CSS tier in `src/app/globals.css`, mirroring the existing phone
tiers, plus one guard test in `src/components/finalUiGuards.test.ts`:

```css
@media (min-width: 900px) and (max-height: 700px) {
  .guest-onboarding .home-motion-heading { padding: 0.6rem 1rem; }
  .guest-onboarding .home-motion-body { padding: 0.75rem 1rem 1rem; gap: 0.55rem; }
  .guest-onboarding .side-split-half { min-height: 60px; }
  .guest-onboarding .home-start-block { gap: 0.55rem; }
}
```

Touch targets stay at or above 44px; tall desktop windows and all phone
layouts are out of scope of the query.

## Verification

- Injection measurement on the live page (the new block extracted from
  `globals.css`, applied with `addStyleTag`, before/after at 10 viewports):
  button bottom 676 → 606px at 1280x640, 1366x625, 1280x667 and 1024x640;
  658 → 589px at the 900px boundary; unchanged at 1280x720, 1280x900,
  899x640, 390x640 and 390x844. Button height stays 52px; side halves
  86 → 76px (content-driven, no clipping); no horizontal overflow anywhere.
- Focused vitest: 6 files, 58 tests passed (finalUiGuards 21 including the new
  guard, GuestArena 13, debateRoomDesign 12, todayDesign 6,
  politicalIdentifierView 4, typeScaleGuards 2).
- `eslint --max-warnings 0`: clean. `tsc --noEmit`: clean.
- NOT run: full unit suite, production build, DB-backed e2e. Reason: this
  machine is shared with other agents' npm/build work, a previous run's vitest
  process is hung in this repo, and a `next start` server is serving `.next`
  on port 4225; the recorded lesson (evening checkpoint 2026-12-18) is to
  avoid concurrent npm/build operations in this repo. The CSS rule itself is
  verified by the injection measurement above; a build plus a visual pass
  should confirm it in the compiled bundle.
- Scripts: `scratch/measure-fold.js`, `scratch/measure-card.js`,
  `scratch/verify-fold.js` (agent working directory).

## Remaining / parked

- A long motion title at short desktop heights can still push Start below the
  measured 606px (the phone tiers clamp the title; this tier does not).
  Candidate for a future pass if a real long title measures over the fold.
- Real screen-reader session, Inspicado screens (site offline), retest day-1
  retargeting (data-gated per docs/status.md) and the blind-test "generic dark
  cluster" rebrand (owner decision) remain parked as before.

## Append-only addendum: long-title desktop tier (scheduled 20:54 run)

The next parked candidate was tested with a real title from
`src/lib/topicFallbacks.ts`: "Social media accounts should require identity
verification to post publicly, while remaining anonymous to readers". With the
earlier compact desktop tier, Start measured 670px at 1280x640 and 645px at
900x640. At 1280x720, where that compact tier does not apply, it measured 740px.
The primary action could therefore still be cut off by a real motion, not just
by an artificial fixture.

### Reference and competitors inspected this round

- https://inspicado.com/ was reloaded in OpenBot Browser. It still shows the
  deliberate offline message about heavy bot traffic; diagnostics recorded
  HTTP 503. No product screens were available and none are claimed.
- https://www.kialo.com/ and
  https://www.kialo.com/are-purity-pledges-harmful-29355 were inspected. The
  public discussion's info panel and tree view showed a thesis, Pro/Con claims,
  nested claims and impact-rating controls. This supports keeping the motion
  and the learner's exact words visible rather than hiding the record.
- https://debateowl.com/ and https://debateowl.com/ai-debate were inspected.
  The no-account mini-round exposes motion, For/Against, a 600-character
  argument field, a disabled empty submit and a judge note described as not a
  score. The form was not submitted.
- https://publicforumai.com/ was inspected at landing/page level, including its
  full-practice entry and save-and-switch-rounds claim. No round was started or
  submitted. Broad web searches for AI debate and online debate platforms were
  used as a lead list only; coverage is not exhaustive and no branding or
  wording was copied.

### Implemented

Added one scoped rule to `src/app/globals.css`:

```css
@media (min-width: 900px) and (max-height: 760px) {
  .guest-onboarding .home-motion-title {
    font-size: 1.18rem;
    line-height: 1.22;
  }
}
```

The title is smaller on short desktop windows but is not line-clamped and has
no new overflow hiding. This keeps the complete motion readable while bringing
Start into view. A guard in `src/components/finalUiGuards.test.ts` pins the
rule and rejects `line-clamp` or `overflow: hidden` in this tier. A two-line
clamp was measured and rejected because it hid part of the real title.

### Verification and limits

The existing `next start` server on port 4225 was left running and serves an
older compiled bundle. The following measurements therefore inject the exact
edited source tiers into the live guest page at `http://localhost:4225/`; they
are browser measurements, not compiled-build verification.

| Viewport | Start bottom before this tier | Start bottom with this tier |
| --- | ---: | ---: |
| 1280x625 | 670px | 611px |
| 1280x640 | 670px | 611px |
| 1366x625 | 670px | 611px |
| 900x640 | 645px | 599px |
| 1280x720 | 740px | 681px |
| 1280x760 | 740px | 681px |
| 1280x768 (tier off) | 740px | 740px, still inside the fold |
| 899x640 (phone rule) | 549px | 549px, unchanged |
| 390x640 (phone rule) | 595px | 595px, unchanged |

Start stayed 52px high, desktop titles computed `line-clamp: none`, and no
horizontal overflow appeared at the measured sizes. At 1280x640 the ordinary
title's Start position moved from 606px to 588px. The guided Start journey was
then exercised at 1280x640: it reached Round 1 of 3, "Make your case", with the
response composer present. No guided content was sent to an AI provider.

- Focused Vitest: 6 files, 59 tests passed, including the new guard. The first
  invocation using unsupported `--minWorkers` exited before running tests; the
  corrected invocation without that flag is the reported pass.
- Changed-file ESLint (`src/components/finalUiGuards.test.ts`,
  `--max-warnings 0`): passed, exit 0. TypeScript `tsc --noEmit --pretty false`:
  passed, exit 0. `git diff --check` for the edited source files: passed.
- Full-repo ESLint was started but stopped after producing no result on the
  shared machine: unrun, not a pass. Full unit suite, production build and
  DB-backed e2e were not run. The build remains important to confirm the rule
  in the compiled bundle.
- Files changed in this addendum: `src/app/globals.css`,
  `src/components/finalUiGuards.test.ts`, and this local note. All earlier
  uncommitted and staged work was preserved. Nothing new was staged, committed,
  pushed, deployed or written to Notion.

### Next parked item

The phone title clamp still hides part of this real long title at 390x640
(measured title `scrollHeight` 85px versus `clientHeight` 63px). A future pass
should offer the full motion without pushing Start off the phone screen; that
needs a small interaction/design decision rather than silently extending the
desktop rule. Real screen-reader testing, Inspicado screens, day-1 retargeting
and the owner-decision rebrand remain parked as before.

## Append-only addendum: full phone motion and very-short-phone Start (scheduled 21:48 run)

This addendum supersedes the parked phone-title item above. The accumulative
uncommitted tree was preserved. No routine, bot profile, external service or
Notion page was changed.

### References and access limits this round

- https://inspicado.com/ was opened in OpenBot Browser. It still showed the
  deliberate offline message about heavy bot traffic and diagnostics recorded
  HTTP 503 at 2026-12-18T21:56:48Z. No Inspicado product screens were available
  and none are claimed.
- Broad web searches for AI debate practice, no-account debate tools, argument
  mapping and critical-thinking apps produced a lead list including Debate
  Arena, Symbai, Rationale, Debagle, DebateOwl, Kialo Edu, PublicForumAI and
  Argumentree. Search results were leads only, not exhaustive coverage.
- https://www.debatearena.app/ was inspected at landing level. The first
  "Debate the AI" link reached https://www.debatearena.app/ai, but the captured
  page text and elements were empty, so no complete Debate Arena flow is
  claimed.
- https://symbai.ai/ was inspected at landing level, including its debate and
  argument-mapping positioning. The Argument Mapping tab click timed out; a
  later snapshot had Cloudflare Turnstile diagnostics. No complete Symbai flow
  is claimed.
- https://rationaleonline.com/ and https://rationaleonline.com/editor were
  inspected. The demo editor exposed argument-mapping controls and an explicit
  demo-edition notice. No map was submitted or saved.
- The adapted idea is to keep the object being practised, the motion or
  argument, readable before the primary action. No branding, assets or wording
  were copied.

### Finding and implemented change

The existing phone tiers clamped `.home-motion-title` to three lines. A real
113-character fallback title measured `scrollHeight` 85px against `clientHeight`
63px at 320x568 and 360x640; at 320x568 Start already ended at 595px, 27px below
the fold. The earlier 390x640 measurement in this note is retained as separate
evidence from a different browser/font run.

Removed the title's webkit box display, three-line clamp, box orientation and
hidden overflow from both phone height tiers. Added one scoped
`@media (max-width: 899px) and (max-height: 600px)` tier that keeps a visible
one-line "Make your case." heading, tightens the motion card and Start-block
spacing, and sets the title to 1rem/1.12. The prompt and privacy clamps are
unchanged. Start remains 52px high and the side targets retain their existing
44px minimum. No component state, user input or data flow changed.

### Browser evidence

The running server on port 4225 is an older compiled bundle. These measurements
therefore injected the edited media blocks verbatim into its server-rendered
page, with a reset representing the removed clamp declarations. They are source
injection measurements, not compiled-build verification. JavaScript was disabled
for the layout probes so the live motion could not replace the fixture mid-read.

| Viewport | Title client/scroll before | Title client/scroll after | Start bottom before | Start bottom after | Fold margin after |
| --- | ---: | ---: | ---: | ---: | ---: |
| 320x568 | 63/85px | 72/73px | 595px | 554px | 14px |
| 360x640 | 63/85px | 85/85px | 595px | 616px | 24px |
| 390x640 | 63/64px | 63/64px | 595px | 595px | 45px |
| 390x844 | 69/93px | 92/93px | 750px | 773px | 71px |

The remaining 1px client/scroll differences are fractional line-box rounding;
the edited title has `overflow: visible`, not a clipping clamp. No horizontal
overflow appeared at the measured sizes. The current desktop tiers were also
injected as a control at 1280x640, where Start measured 611px with a 29px fold
margin; the new phone queries do not apply there.

Screenshots were captured and visually inspected at 320x568, 390x640, 390x844
and 1280x640. They show the complete real title and the Start action on screen.
An accessibility-tree snapshot at 320x568 exposed heading "Make your case."
(level 1), the complete 113-character motion (level 2), and button "Start a free
practice". Focusing Start produced a 2px solid outline with 2px offset. This is
an accessibility-tree check, not a real screen-reader session.

### Checks and limits

- Focused Vitest: 6 files, 60 tests passed, including the new guard in
  `src/components/finalUiGuards.test.ts`.
- Changed-file ESLint with `--max-warnings 0`: exit 0. TypeScript
  `tsc --noEmit --pretty false`: exit 0. Both were rerun separately after a
  combined wrapper timed out and lost its exit statuses.
- `git diff --check` for the edited source files passed.
- The guided Start journey passed on the instrumented rerun at 320x568: Round 1
  of 3 opened, the response composer was enabled, and no external requests were
  observed while external requests were blocked. An initial probe timed out
  waiting for the composer and was not counted as a pass.
- Full-repo ESLint, the full unit suite, production build and DB-backed e2e were
  not run. The existing server and other agents' work made a concurrent build
  unsafe on this shared machine. A compiled-build visual pass remains needed.
- Reduced motion and a real screen-reader session were not separately tested;
  this change adds no animation.

Repo files changed in this addendum: `src/app/globals.css`,
`src/components/finalUiGuards.test.ts`, and this note. Probe scripts, logs and
screenshots are local scratch artifacts under the agent working directory's
`scratch/` folder. Nothing new was staged, committed, pushed, deployed or
written to Notion.

### Next parked item

Measure a real overlong live AI motion at 320x568. The curated fallback maximum
was tested, but an unbounded AI title could still wrap beyond the available
height; if that happens, use a disclosure design rather than shrinking text
further. Real screen-reader testing, compiled-build verification, Inspicado
screens when the service returns, day-1 retargeting (data-gated), and the
owner-decision blind-test rebrand remain parked.

## Append-only addendum: overlong live-motion disclosure (scheduled 22:27 run)

The accumulated staged and unstaged work was preserved. This addendum supersedes
the parked long-title item above with a measured sanitizer-bound fixture, not a
claim about a real model response.

### References and access limits this round

- https://inspicado.com/ was opened in OpenBot Browser. It still showed the
  deliberate offline message about heavy bot traffic; diagnostics recorded HTTP
  503 at 2026-12-18T22:33:44Z. No Inspicado product screens were available.
- Broad web searches covered AI debate practice, no-account debate tools and
  argument-mapping apps. Leads included Debate Arena, Symbai, Rationale, Kialo,
  DebateOwl, PublicForumAI, Debagle, ArguFight, EveryFreeTool, Debate Ladder,
  DebateThisNow, TalkTo.ai and VoxArena. Search results were leads only, not
  inspected coverage, and the review is not exhaustive.
- https://www.debatearena.app/ and https://www.debatearena.app/ai were opened.
  The landing capture exposed only language/help controls and `/ai` was empty,
  with script/network diagnostics. No complete flow is claimed.
- https://symbai.ai/ was read at landing level, including its combined debate
  and argument-mapping positioning. No complete flow was started.
- https://rationaleonline.com/editor was inspected. The demo edition exposed
  grouping, reasoning and scratchpad controls. No map was submitted or saved.
- https://www.kialo.com/are-purity-pledges-harmful-29355 returned the page title
  and home link but no readable discussion tree in this run; script/CSP and a
  metrics 503 limited the capture. No tree inspection is claimed this round.
- https://debateowl.com/ai-debate exposed a motion selector, For/Against radios,
  a 600-character argument field, a disabled empty submit and a worked example
  whose judge note is explicitly not a score. The form was not submitted.
- https://publicforumai.com/ exposed Flow, Casewriter and full Practice Round
  entries. https://everyfreetool.com/education-tools/debate-practice exposed
  topic categories, topic choices, a custom-topic field and For/Against/Random
  controls. https://debagle.com/ exposed its ranked 1v1 video-debate and scoring
  entry points. No round was started on any of those three services.
- The native markup pattern was checked against the MDN `summary` reference:
  https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/summary.
  The adapted idea is progressive disclosure for an exceptional motion while
  the primary action stays visible. No branding, assets or wording were copied.

### Finding and fixture limits

`src/lib/topicSanitizer.ts` caps generated titles at 140 characters;
`src/lib/guestLive.ts` accepts restored live titles up to 400. The longest
curated fallback is 113 characters and the longest guided motion is 65. A
synthetic 140-character title therefore exercises the generated-title boundary,
but it is not a real AI response and the slice ends mid-word.

The real `GuestArena` markup was rendered with the repo's Vitest runtime. The
fixture layered the edited source CSS over the older running bundle's compiled
Tailwind reset, with an explicit heading-only reset for the removed old phone
clamp. It is a static fixture, not the live database-backed app or a compiled
production build. The final fixture had zero scripts, zero console errors and
zero external requests. Earlier loader and Next-hydration fixture attempts were
invalid and their measurements were discarded.

With that fixture, the full 140-character title pushed Start below the fold on
three phone sizes and the short desktop control. The implemented disclosure
produced these measured positions:

| Viewport | Start bottom before | Fold margin before | Start bottom after | Fold margin after |
| --- | ---: | ---: | ---: | ---: |
| 320x568 | 620px | -52px | 555px | 13px |
| 360x640 | 668px | -28px | 606px | 34px |
| 390x640 | 647px | -7px | 606px | 34px |
| 390x844 | 810px | 34px | 739px | 105px |
| 1280x640 | 645px | -5px | 597px | 43px |

Start remained 52px high. The new summary is 44px high, and no horizontal
overflow appeared at any measured size.

### Implemented

- Titles over 120 characters now use a native `details`/`summary` disclosure in
  `src/components/GuestArena.tsx`. Ordinary titles keep the previous heading and
  layout. The closed summary shows a one-line preview and "Read full motion";
  expanding it reveals the complete, unclamped `h2` and changes the cue to
  "Show less". No title substring is produced in JavaScript.
- The disclosure variant labels its region "Today's motion" so the region keeps
  an accessible name while the full heading is collapsed. The summary has a
  44px minimum target and a 2px focus outline with 2px offset.
- `src/app/globals.css` scopes the extra compact gap only to disclosure cards at
  `max-width: 899px` and `max-height: 600px`. No component state, user input,
  data flow or animation changed.
- Regression coverage was added in `src/components/GuestArena.test.tsx` and
  `src/components/finalUiGuards.test.ts` for the threshold, complete heading,
  region label, target, focus rule and unclamped expanded heading.

### Verification and remaining limits

- Final focused Vitest: 6 files, 62 tests passed. Direct TypeScript: exit 0.
  Changed-file ESLint from the repo root with `--max-warnings 0`: exit 0.
  `git diff --check` for the edited source files passed.
- Chromium keyboard checks opened and re-closed the disclosure with Enter at all
  five sizes. Focus computed as 2px solid with 2px offset. The full heading was
  hidden while closed and visible while open; client/scroll heights differed by
  at most 1px from fractional line-box rounding. Re-closing restored the same
  Start position every time.
- Chromium accessibility-tree checks found the complete title and "Read full
  motion" while closed, the level-2 full heading and "Show less" while open,
  and the region name "Today's motion" in both states. This is not a real
  screen-reader session.
- Reduced-motion emulation at 390x844 passed the same keyboard journey. The
  fixture contained no scripts, so the native disclosure also worked without
  app JavaScript. Closed and open screenshots at 320x568 and 1280x640 were
  captured and visually inspected.
- Computed token contrast for the new cue is 6.94:1 on the dark surface and
  5.56:1 on the light surface.
- A combined TypeScript/ESLint wrapper timed out and left no statuses; separate
  direct reruns passed. An absolute-path ESLint attempt only produced ignore
  warnings and was rerun correctly from the repo root. One new test expectation
  initially missed React's `&#x27;` apostrophe escaping; correcting that test
  string produced the final pass.
- Not run: the full unit suite, full-repo ESLint, production build, DB-backed
  e2e and a real screen-reader pass. The live guided Start journey was not
  rerun this round. The existing port-4225 server and other agents' work made a
  concurrent production build unsafe on this shared machine.

Repo files changed in this addendum: `src/components/GuestArena.tsx`,
`src/components/GuestArena.test.tsx`, `src/app/globals.css`,
`src/components/finalUiGuards.test.ts`, and this note. Probe scripts, logs,
fixtures and screenshots are local scratch artifacts under the agent working
directory's `scratch/` folder. Nothing new was staged, committed, pushed,
deployed or written to Notion.

### Next parked item

Verify the disclosure in a compiled production build with a real stored AI
motion at 320x568, then walk it with a real screen reader. Inspicado screens
when the service returns, day-1 retargeting (data-gated), and the owner-decision
blind-test rebrand remain parked.

## Append-only addendum: restored failed-repair gate (scheduled 23:27 run)

The agent profile, repository guidance, current source and tests, existing
review notes, git status, and local skill "Specific, not generic website design"
revision 34 were read. The accumulated staged and unstaged work was preserved.
This was a small state-and-honesty fix, not a new visual direction. No new
signature move, brand work, SEO work, paywall work, swarm, or routine change was
needed; those skill sections were skipped as irrelevant to this fix.

### References and access limits this round

- https://inspicado.com/ was reloaded in OpenBot Browser at 2026-12-18T23:31:05Z.
  It still returned HTTP 503 and the deliberate offline message about heavy bot
  traffic. No Inspicado product screens were available and none are claimed.
- Broad web searches for AI debate practice, no-account tools, argument mapping,
  and critical-thinking apps produced leads including VoxArena, DebateAI,
  DebateOwl, EveryFreeTool, Rationale, Symbai, Kialo, PublicForumAI, Debagle,
  and Debate Arena. Search results were leads only, not exhaustive coverage.
- https://voxarena.ai/en/create was inspected at its public configurator. It
  exposed a topic field, format and debater controls, a disabled start action
  until the topic had at least 5 characters, and a sign-in requirement. No
  debate was started.
- https://www.debateai.org/debate redirected to
  https://www.debateai.org/?practice=1. The practice setup exposed a question,
  Yes/No side, Friendly/Standard/Expert levels, Start debate, and Let Socrates
  go first. No round was submitted.
- https://debateowl.com/ai-debate was inspected, including its no-account form,
  disabled empty submit, and complete worked example. The form was not sent.
- https://everyfreetool.com/education-tools/debate-practice was inspected at
  topic/category, custom-topic, and side-selection level. No round was started.
- https://rationaleonline.com/editor was inspected. The demo edition exposed
  grouping, reasoning, and scratchpad controls. No map was submitted or saved.
- https://symbai.ai/ was read at landing level. Cloudflare Turnstile diagnostics
  appeared; no complete Symbai flow is claimed.
- https://www.debatearena.app/ai was attempted, but its snapshot was interrupted
  by page navigation/unloading. No Debate Arena flow is claimed this round.
- The adapted idea is only to make the restored state match the learner's actual
  repair outcome. No branding, assets, wording, or competitor flow was copied.

### Finding and implemented change

`parseGuestArenaProgress` accepts a repair with `succeeded: false`, and
`restoreArena` restores that repair and its text. Before this addendum,
`GuestResult` received `repairSucceeded={!!repair}`, so any restored repair
object looked successful. A restored `retest` or `done` stage also rendered
without checking that outcome. The new regression check failed against the old
code: the result contained `guest-retest-cta` instead of
`guest-retest-waiting` (1 failed, 14 passed in that file).

The result now receives `repairSucceeded={repair?.succeeded === true}`. When a
restored failed repair is found in `retest` or `done`, the initial stage becomes
`result`, so the learner returns to the editor with the draft and responses
preserved instead of entering a retest they have not earned. The regression
check covers `result`, `retest`, and `done`, and asserts that the failed rewrite
remains visible. No network request, storage schema, animation, or layout rule
changed.

### Verification and remaining limits

- After the fix, `GuestArena.test.tsx`: 15/15 passed. The wider focused run:
  8 files and 100/100 tests passed, covering the guest arena, UI guards, loop
  restoration, assessment, live guest state, retest, motions, and side choice.
- Changed-file ESLint for `GuestArena.tsx` and `GuestArena.test.tsx` with
  `--max-warnings 0`: exit 0. TypeScript `tsc --noEmit --pretty false`: exit 0.
  `git diff --check`: exit 0.
- The changed journey was exercised through the real component's static render
  and restoration codec, not through a compiled browser build. No new visual
  screenshot pass was needed for this non-visual state change, and none is
  claimed.
- Not run: the full unit suite, full-repo ESLint, production build, DB-backed
  e2e, live local-browser journey, and real screen-reader session. Existing
  Next servers on ports 4174 and 4225 plus another agent's Vitest process made
  a concurrent build unsafe on this shared machine.
- Repo files changed in this addendum: `src/components/GuestArena.tsx`,
  `src/components/GuestArena.test.tsx`, and this note. Before/after logs are
  local scratch artifacts under the agent working directory's `scratch/` folder.
  Nothing new was staged, committed, pushed, deployed, or written to Notion.

### Next parked item

Verify the restored failed-repair journey in a compiled production build at
phone and desktop widths, then walk it with a real screen reader. The earlier
parked items remain: compiled verification of the overlong-motion disclosure
with a real stored AI motion, Inspicado screens when the service returns,
day-1 retargeting (data-gated), and the owner-decision blind-test rebrand.
## Append-only addendum: dictation input preservation (scheduled 23:42 run)

The agent profile, repository guidance, current source and tests, existing
review notes, git status, and local skill "Specific, not generic website design"
revision 34 were read. The accumulated staged and unstaged work was preserved.
This was a small input-preservation fix in the signed-in debate composer, not a
new visual direction. No new signature move, brand work, SEO work, paywall
work, swarm, or routine change was needed; those skill sections were skipped as
irrelevant to this fix.

### References and access limits this round

- https://inspicado.com/ was reloaded in OpenBot Browser at 2026-12-18T23:44Z.
  It still shows the deliberate offline message about heavy bot traffic (HTTP
  503 in earlier diagnostics). No Inspicado product screens were available and
  none are claimed.
- https://itsdebatable.com/newvoice and https://itsdebatable.com/voice-debate
  were opened; both redirect to https://debatable.com/learn#ai-plan, which
  states the AI practice drills require sign-in, so no public voice composer
  flow could be inspected there.
- https://www.argufight.com/ was inspected at landing level. It advertises
  "Voice Input - Speak Your Arguments ... Click the mic and speak your argument
  naturally - our speech-to-text engine transcribes it instantly", but the
  composer itself sits behind sign-up. No dictation flow was walked.
- The earlier competitor set (VoxArena, DebateAI, DebateOwl, EveryFreeTool,
  Rationale, Symbai, Kialo, PublicForumAI, Debagle, Debate Arena) stands from
  previous rounds; this round added no newly inspected flow. Coverage is not
  exhaustive and no branding, assets, or wording was copied. The adapted idea
  is only the floor rule that dictation must never discard what the learner
  already wrote or said.

### Finding and implemented change

MessageComposer (used by the solo room DebateLivePanel and by PvpRoom) had two
input-loss bugs in its voice dictation, which is on by default
(voiceInputEnabled is true unless NEXT_PUBLIC_VOICE_INPUT=0):

1. Typed text was silently discarded when dictation started. While listening,
   the textarea mirrored only the live transcript (displayValue = listening ?
   transcript + interim : text), hiding anything typed before, and the stop
   button committed setText(transcript), overwriting the typed text.
2. Dictated words vanished when the mic ended without a click. The recognition
   hook onend (browser silence timeout) and onerror (permission, network) set
   listening=false; the display reverted to text, which was never updated
   during dictation, so the dictated transcript disappeared from the draft.
   Only the stop button committed it.

The fix keeps dictation additive. dictationDisplay(base, transcript, interim)
joins the typed base, final transcript and live interim for the listening
display (the textarea is disabled while listening, so text is frozen and is
exactly the base); dictationCommit(base, transcript) joins base and final
transcript for every commit. The stop button snapshots the base at dictation
start and commits through dictationCommit; a new effect commits the final
transcript when listening transitions to false for any reason (auto-end or
error), reading a transcript mirror effect declared before it; and submit sets
a skip flag so a send that stopped the mic keeps exactly what was sent (a
failed send still holds the full draft, a successful send still clears it).
Pure-voice flows behave as before; interim words are still not committed
(they were never confirmed by the recogniser). No network request, storage
schema, scoring, or layout rule changed.

### Verification and remaining limits

- New regression file src/components/MessageComposer.dictation.test.tsx: 11
  tests (combining rules plus static-render wiring through a mocked speech
  hook). Against the old displayValue expression the wiring test failed (1
  failed, 10 passed); with the fix, 11/11 passed.
- Focused run: 7 files, 45/45 tests passed (dictation, draft restore,
  DraftCheckPanel, RoundFlow, StreamingOpponentReply, GuestArena,
  composerDraft).
- Changed-file ESLint with --max-warnings 0: exit 0 (an initial render-phase
  ref write was flagged by react-hooks/refs and moved into a mirror effect
  declared before the commit effect). TypeScript tsc --noEmit: exit 0.
  git diff --check: exit 0.
- Not run: the full unit suite, full-repo ESLint, production build, DB-backed
  e2e, and a real-browser microphone walk. The repo has no DOM test
  environment (node env, no jsdom or testing-library), so click-level
  dictation behavior is verified by the pure combining tests, the mocked-hook
  static render, typecheck and review, not by an interactive session. Two
  next start servers (ports 4174, 4225) and another agent's Vitest process
  made a concurrent build unsafe on this shared machine.
- Known remaining limit, unchanged by this fix: a final transcript segment
  that arrives after the stop click (the recogniser's late onresult) is not
  committed, and dictation still in progress when the composer unmounts is not
  written to the draft. Both match pre-fix behavior.
- Repo files changed in this addendum: src/components/MessageComposer.tsx, new
  src/components/MessageComposer.dictation.test.tsx, and this note.
  Before/after logs are local scratch artifacts under the agent working
  directory's scratch/ folder (dictation-pass-*.log). Nothing new was staged,
  committed, pushed, deployed, or written to Notion.

### Next parked item

Walk the dictation journey with a real microphone in a compiled build (type,
then dictate, then stop; dictate, then let the mic time out; deny mic
permission mid-dictation), at phone and desktop widths. The earlier parked
items remain: compiled verification of the restored failed-repair journey and
the overlong-motion disclosure, a real screen-reader session, Inspicado screens
when the service returns, day-1 retargeting (data-gated), and the
owner-decision blind-test rebrand.

## Append-only addendum: dictation finishing window (scheduled 23:57 run)

This addendum supersedes the late-final-segment limit parked above. The agent
profile, repository guidance, current source and tests, existing notes, git
status, and local skill "Specific, not generic website design" revision 34 were
read. The accumulated staged and unstaged work was preserved. No routine, bot
profile, external service, or Notion page was changed.

**Idea sentence:** this composer feels like a careful debate notebook because
every typed or dictated word survives the microphone hand-off, and the learner
can trust Stop and Send not to eat the last sentence. This is the skill's small
fix route, not a new visual direction. The existing additive dictation is the
signature interaction; no rebrand, SEO, paywall, swarm, or routine work was
needed. Cost per accepted change was not measured.

### References and access limits this round

- https://inspicado.com/ was reloaded in OpenBot Browser at
  2026-12-19T00:01:41Z. It still returned HTTP 503 and the deliberate offline
  message about heavy bot traffic. No Inspicado product screens were available
  and none are claimed.
- Broad web searches for AI debate practice, no-account tools, voice input,
  argument mapping, and critical-thinking apps produced leads including
  DebateOwl, Kialo Edu, PublicForumAI, Debatable, Debagle, Debate Ladder, and
  VoxArena. Search results were leads only, not inspected coverage or
  exhaustive coverage.
- https://debateowl.com/ai-debate was inspected at its public mini-round and
  worked example. The page exposed a motion selector, For/Against radios, a
  600-character argument field, a disabled empty submit, and a judge note
  described as not a score. The worked example keeps the original argument
  visible while it is repaired. No form was submitted.
- https://everyfreetool.com/education-tools/debate-practice was inspected at
  topic and category level. No round was started.
- https://www.debateai.org/?practice=1 was inspected. The setup exposed a
  practice question, Yes/No side, Friendly/Standard/Expert levels, Start debate,
  and Let Socrates go first. No round was submitted.
- https://rationaleonline.com/editor was inspected. The demo edition exposed
  grouping, reasoning, and scratchpad controls. No map was submitted or saved.
- https://publicforumai.com/ and https://publicforumai.com/setup.html were
  inspected. The landing page describes saving and switching unfinished rounds.
  The setup exposed a 500-character resolution, skill level, side, speaking
  order, a disabled Start action until the required choices are made, and a
  microphone-permission notice. No round was started and no permission was
  requested. The adapted idea is to preserve unfinished learner work across
  interruptions.
- https://www.kialo-edu.com/ was inspected at landing level, including its
  automatically saved discussion maps. The Explore a Demo click remained on the
  landing page, so no demo map is claimed. CSP diagnostics blocked its Sentry
  connection.
- https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/stop was
  inspected. It states that stop() stops incoming audio and attempts to return
  a result based on audio captured so far through a result or nomatch event.
  The implementation therefore waits for the recognition end event instead of
  treating the Stop click as the end of the transcript.

No branding, assets, wording, or competitor flow was copied.

### Finding and implemented change

The previous hook called recognition.stop() and immediately set listening to
false. A final onresult can arrive after that click and before onend. The
composer had already left dictation mode and run its end commit, so that last
final segment was not added to the draft.

- `src/components/useSpeechRecognition.ts` now has a `stopping` state. A normal
  Stop enters that state and keeps `listening` true until onend or onerror, so
  the final result remains in the live transcript. `stop(true)` is the explicit
  immediate release used by Send. A missing recognition or a thrown stop()
  releases the state instead of leaving it stuck.
- `src/components/MessageComposer.tsx` no longer commits early in the Stop
  click. The existing end transition commits the latest mirrored transcript for
  manual Stop, silence timeout, and mic error. Send uses `stop(true)` and the
  existing skip flag so exactly what was sent remains in the draft, including
  after a failed request.
- While finishing, the mic button is disabled to prevent a second session, the
  textarea remains disabled until the final result arrives, and a polite status
  says "Finishing dictation…". Send remains available as an explicit snapshot;
  results arriving after Send are intentionally not added to that sent draft.
- `src/components/speechCleanup.test.ts` had a stale exact-source assertion
  from the previous dictation change. It failed before this round (1 failed,
  2 passed) and now checks the actual contract: Send releases before
  `await onSubmit`, while normal Stop waits for the final result and end event.

No network request, storage schema, scoring, animation, or layout rule changed.

### Verification and remaining limits

- An initial late-result regression harness failed against the old code (6
  failed, 14 passed). An intermediate callback approach was discarded after
  ESLint flagged a render-phase ref read. The final event-order implementation
  contains no such callback or render-phase ref access.
- Final regression files: 17/17 tests passed across
  `MessageComposer.dictation.test.tsx` and `speechCleanup.test.ts`.
- Wider focused suite: 71/71 tests passed across 13 files, covering the
  composer, draft restore, draft check, round flow, streaming reply, guest
  arena, draft storage, speech cleanup and watchdogs, and UI/input guards.
- Changed-file ESLint with `--max-warnings 0`: exit 0. TypeScript
  `tsc --noEmit --pretty false`: exit 0. `git diff --check` for the edited
  source and test files: exit 0.
- Not run: the full unit suite, full-repo ESLint, production build, DB-backed
  e2e, and a real-browser microphone walk. Final process inspection still showed
  next start servers on ports 4174 and 4225 and another agent's Vitest process,
  so concurrent build work was left alone. Those processes were not touched.
- The repo has no DOM test environment. Verification used pure combining tests,
  mocked-hook static rendering, lifecycle source guards, typecheck, and diff
  review, not an interactive session. Phone/desktop screenshots and a real
  screen-reader session were not done; the new status text is not visually
  verified in a compiled build.
- The finishing state relies on the platform's onend contract. A browser that
  never fires either onend or onerror after stop() was not simulated. Dictation
  still in progress when the composer unmounts also remains outside this fix.

Repo files changed in this addendum: `src/components/MessageComposer.tsx`,
`src/components/useSpeechRecognition.ts`,
`src/components/MessageComposer.dictation.test.tsx`,
`src/components/speechCleanup.test.ts`, and this note. Logs are local scratch
artifacts under the agent working directory's `scratch/` folder
(`late-dictation-*.log`). Nothing new was staged, committed, pushed, deployed,
or written to Notion.

### Next parked item

In a compiled build, walk Stop with a real microphone and with a mocked
recogniser that delivers a final result between Stop and onend. Also walk Send
during finishing, silence timeout, denied permission, a missing onend, and
accidental unmount at phone and desktop widths, then check the status with a
real screen reader. Earlier parked items remain: compiled verification of the
restored failed-repair journey and overlong-motion disclosure, Inspicado screens
when the service returns, day-1 retargeting (data-gated), and the owner-decision
blind-test rebrand.

### Addendum 2026-12-19 (routine run, 00:20-00:40 UTC) — finishing-state watchdog

**Finding.** The finishing state added in the previous round had no upper
bound. A browser that never fires `onend` or `onerror` after `stop()` would
leave the composer in "Finishing dictation…" forever: textarea disabled, mic
disabled, only Send works. The previous round listed that browser as
unsimulated; this round closes the gap in code, following the repo's existing
speech-synthesis watchdog pattern (`speechWatchdog.test.ts`).

**Change (`src/components/useSpeechRecognition.ts` only; the composer is
untouched).**

- `FINISHING_STATE_TIMEOUT_MS = 5000` bounds the finishing state. On expiry
  the hook detaches the stale session's handlers, calls `abort()` so no audio
  capture is left open, releases `listening`/`stopping`, and calls `onEnd`.
  The composer's existing listening transition then commits the transcript
  received so far: confirmed words are kept, only unconfirmed interim words
  are dropped, exactly as on a normal end.
- The watchdog is cleared on every exit path: `onend`, `onerror`, immediate
  stop (Send), missing recognition, a thrown `stop()`, a new `start()`, and
  unmount.
- Late events from a replaced session are ignored (an identity guard
  `recognitionRef.current !== recognition` on `onresult`/`onend`/`onerror`),
  so restarting dictation after a watchdog release cannot be knocked out by
  the old session's delayed `onend`.

**Research this round.**

- https://inspicado.com/ reloaded in OpenBot Browser at 2026-12-19T00:20Z:
  still the deliberate offline page (heavy bot traffic message). No product
  screens were available and none are claimed.
- https://symbai.ai/ inspected at landing level: critical-thinking positioning
  ("learn how to think, not what to think"), argument mapping plus debate,
  gamified drag-and-drop, Plans and Sign Up. No app flow entered (sign-up
  wall). No idea adapted; nothing copied.
- https://www.debatearena.app/ai tab failed to snapshot (idle tab had
  unloaded); recorded as an access limit, not as coverage.
- Earlier rounds' competitor coverage (DebateOwl, PublicForumAI, DebateAI,
  Rationale, Kialo Edu, EveryFreeTool) stands.

**Verification.**

- Regression validity: with the hook temporarily reverted (git stash
  round-trip on that one file), `speechCleanup.test.ts` went 6 failed / 3
  passed, including all four new watchdog guards; restored, 9/9 passed.
- Focused suite: 147/147 tests across 16 files (composer dictation and draft,
  speech cleanup and synthesis watchdogs, draft check, round flow, streaming
  reply, guest arena, repair, UI guards, word diff).
- ESLint `--max-warnings 0` on both changed files: exit 0. `tsc --noEmit`:
  exit 0. `git diff --check` on both changed files: exit 0.
- Not run: full unit suite, full-repo lint, production build, DB-backed e2e,
  and a real-microphone or compiled-browser walk. `next start` servers on
  ports 3000, 4174 and 4225 plus another agent's node processes were still
  running and were not touched.

**Files changed this round:** `src/components/useSpeechRecognition.ts`,
`src/components/speechCleanup.test.ts`, and this note. Nothing staged,
committed, pushed, deployed, or written to Notion. All pre-existing
uncommitted and staged work preserved.

**Next parked item.** Compiled-build walk of the watchdog path itself: a
mocked recogniser that never fires `onend` after Stop, confirming the 5 s
release, the commit of confirmed words, and the status text with a real
screen reader. Earlier parked items remain: real-microphone Stop and
Send-during-finishing journeys at phone and desktop widths, Inspicado screens
when the service returns, day-1 retargeting (data-gated), and the
owner-decision blind-test rebrand.
