# Very-short-desktop Start fold — guest onboarding (2026-12-19)

Routine round (13:12 scheduled run). Local only: nothing staged, committed,
pushed, deployed, or written to Notion. Builds on the 2026-12-18
short-desktop Start fold pass (`2026-12-18-short-desktop-start-fold.md`).

## Question

The 2026-12-18 round parked: "long-title clamp at short desktop heights
(measure a real long title first)". This round measured it.

## Real title data (from the repo's own curated sources)

- Guest motions (`src/lib/guestMotions.ts`): 7 motions, longest 65 chars.
- Fallback topics (`src/lib/topicFallbacks.ts`): 92 topics, min 43, median 74,
  max 113 chars; 27 of 92 over 80 chars; none over 120, so the >120-char
  native disclosure never triggers for curated data.
- Longest real title measured: "Social media accounts should require identity
  verification to post publicly, while remaining anonymous to readers"
  (113 chars).

## Measurements (live production build, `next start` on :4230, Playwright)

Read-only DOM text injection of real titles; no files changed during
measurement. Start = `.home-start-button` bottom edge vs viewport inner height.

| Viewport | Title | Start bottom before | Visible before |
|---|---|---|---|
| 1366x625 | 113-char real fallback | 611px | yes (14px spare) |
| 1280x640 | 113-char real fallback | 611px | yes |
| 1024x640 | 113-char real fallback | 611px | yes |
| 900x640 | 113-char real fallback | 599px | yes |
| 1280x760 / 1280x900 | 113-char real fallback | 681 / 740px | yes |
| 390x640 / 390x844 | 113-char real fallback | 595 / 754px | yes |
| 1366x625, 1280x640 | synthetic 119/120-char (labelled) | 611px | yes |
| 1280x600, 1366x600, 1024x600 | 113-char real fallback | 611px | **no, 11px below fold** |
| 1280x600 | synthetic 119/120-char (labelled) | 611px | **no** |

Findings:

1. The parked hypothesis did not reproduce at the previously cited folds
   (625px, 640px inner height): every real title and synthetic titles up to
   the 120-char disclosure boundary keep Start visible. No clamp needed there.
2. A real defect exists below that: at 600px inner height (a 720p-height
   browser window) the longest real fallback title puts the primary action
   11px below the fold.

## Change

One scoped tier in `src/app/globals.css`, placed after the 760px tier:

```css
@media (min-width: 900px) and (max-height: 620px) {
  .guest-onboarding .home-motion-body { gap: 0.45rem; }
  .guest-onboarding .side-split-half { padding-top: 0.5rem; padding-bottom: 0.5rem; }
  .guest-onboarding .home-start-block { gap: 0.35rem; }
}
```

Spacing only, mirroring the existing 700px tier's levers. No words hidden
(no line-clamp, no display:none), no target under 44px, no new font size
(type-scale ladder untouched). Chosen over hiding the coaching echo line
(the phone-tier pattern) to keep all content visible.

## Verification

- Candidate verified by CSS injection on the live page at 11 viewports
  BEFORE editing: at 600px height Start bottom 611 -> 587px (visible);
  side-half buttons 63px, challenge 44px, Start 52px; no horizontal
  overflow; viewports 625px and taller and all phone widths byte-identical
  before/after (tier inert outside its range).
- Guard test added in `src/components/finalUiGuards.test.ts` ("keeps the
  guest Start button above very short desktop folds"), mirroring the
  existing 700px/760px tier guards; asserts the tier exists with the exact
  rules and contains no line-clamp / display:none / overflow:hidden.
- Regression validity: with the tier temporarily removed the new test fails
  (1 failed); restored, 25/25 pass in finalUiGuards.
- Focused vitest: 50/50 across finalUiGuards, typeScaleGuards,
  uiDetailGuards, todayDesign, a11yDetails.
- ESLint `--max-warnings 0` on the changed test file: exit 0.
  `tsc --noEmit`: exit 0. `git diff --check`: exit 0.
- Production build (`npm run build`): see round log
  `scratch/round10-build.log`; compiled-page re-measurement numbers below.

### Compiled-page re-measurement (after build)

`npm run build` succeeded (compiled 50s, TypeScript 13.1s, 40/40 static
pages; log `scratch/round10-build.log`). Fresh `next start` on :4230 served
the new compiled CSS; re-measured with real titles (script
`scratch/round10-final-verify.js`, log `scratch/round10-final-verify.log`):

| Viewport | Title | Start bottom | Visible | Targets |
|---|---|---|---|---|
| 1280x600, 1366x600, 1024x600 | 113-char real | 587px | yes (was 611px, below fold) | half 63px, challenge 44px, Start 52px |
| 1280x600, 1366x600, 1024x600 | 50-char real | 541px | yes | same |
| 1366x625, 1280x640, 1280x700 | 113-char real | 611px | yes | unchanged from pre-change |
| 1280x760 / 1280x900 | 113-char real | 681 / 740px | yes | unchanged |
| 390x640 / 390x844 | 113-char real | 595 / 754px | yes | unchanged |

No horizontal overflow at any viewport. Control viewports are byte-identical
to the pre-change measurements. Screenshots:
`scratch/round10-fixed-1280x600.png`, `scratch/round10-control-1366x625.png`
(live guest home page, long real title injected; not the signed-in app).

All test files that read `globals.css` pass: finalUiGuards (25),
typeScaleGuards (2), uiDetailGuards, todayDesign (6), a11yDetails (6),
debateRoomDesign, politicalIdentifierView — 66 tests across 7 files, plus
ESLint, tsc and the production build.

## Research

- https://inspicado.com/ re-checked in OpenBot Browser at 2026-12-19T13:14Z:
  still the deliberate offline page (HTTP 503, "temporarily offline because
  of heavy bot traffic"). No product screens available; recorded as an
  access limit, not as coverage. Earlier rounds' competitor coverage
  (debagle.com, argufight.com, symbai.ai, Kialo, DebateOwl, PublicForumAI,
  DebateAI, Rationale, Kialo Edu, EveryFreeTool) stands. Nothing copied.

## Files changed this round

- `src/app/globals.css` (+13 lines: comment + tier)
- `src/components/finalUiGuards.test.ts` (+18 lines: one guard test)
- This note. Total diff: 31 insertions, 0 deletions. Nothing staged,
  committed, pushed, deployed, or written to Notion.

## Next parked items

- Below ~587px inner height a 3-line title still pushes Start under the
  fold; fixing that means hiding content or accepting scroll — owner
  decision, out of the documented 625-700px scope.
- Real screen-reader session; real-microphone dictation walks (headless
  browsers cannot exercise the mic); Inspicado screens when the service
  returns; day-1 retargeting (data-gated per docs/status.md); owner-decision
  blind-test rebrand.
