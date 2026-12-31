# Design pass — 29 Dec 2026: the home anchor

Reference pack: `docs/ui-references.md` (Captain drive, 29 Dec 2026). Rules applied: unslop parts 1–5 (`docs/unslop-ui-rules-parts1-5.md`), taste rules (`docs/taste-rules-jaimintf.md`), dark-mode rules (`docs/dark-mode-rules.md`). Screens captured at 390×844 (phone), dark theme: the signed-out guest home (`/`) and the FrontDoor fallback (`/motions`, `/login`).

## The bar

- One strong visual anchor per screen — a physical object or a big number — and everything else quiet.
- One accent colour per screen on a calm ground (near-black or pale grey/white).
- Type with one strong weight contrast and one accent word; oversized numerals; one short caption line.
- Real materials, soft shadows and depth over flat rectangles; generous space.
- One idea per screen; big pill buttons; dots for progress.
- Unslop parts 1–5, taste rules, dark-mode rules.

## Audit before (guest home, 390×844)

| # | Finding | Rule |
|---|---|---|
| 1 | Every block weighed the same — brand, headline, motion card, repair example, two disclosures. No anchor, no numeral. | Bar: one visual anchor; unslop 5 #1 |
| 2 | Type rendered in the system UI face: `layout.tsx` loads Geist (`--font-geist-sans`), but `le-studio.css` sets `--font-sans: "Inter", "Segoe UI", system-ui…` and Inter is never loaded. | Unslop 5 #9 (change the default font) |
| 3 | Coloured 2px left borders on the repair example: `.guest-preview-rewrite { border-left-color: var(--speak) }` (`src/app/globals.css:345`) and `.login-preview-rewrite { border-left-color: var(--speak) }` (`src/app/globals.css:910`). | Unslop 1 #1 (no coloured left borders) |
| 4 | Primary CTA was an 8px-radius rectangle (`--radius-sm`), not a pill. | Bar: big pill buttons |
| 5 | Dark ground `#0b0b0d` is effectively neutral black; ink `#f4f4f5` is 96% white; accents at full brightness (`--speak #6fa0ff`, `--success #37c47e`, `--review #f2933a`). | Dark 1 (tint the black), 4 (soften colours), 5 (~90% white) |
| 6 | Cards were flat 1px borders with no top light edge or depth. | Dark 8 (thin light edge), bar: soft shadows |
| 7 | Header carried the eyebrow "THINK IN PUBLIC" under the wordmark. | Unslop 1 #2 (delete extra text) — kept: brand lockup, not a heading eyebrow (decision 2a) |

## What changed

- `src/components/GuestArena.tsx` — the motion card heading becomes the anchor: a big daily number (`No. 131` on 29 Dec, `dailyNumber(today)`) with the quiet caption "Today's motion"; the old kicker suffix "· your first practice / · your next practice" is deleted (unslop 1 #2).
- `src/app/globals.css` — design-pass block at the end:
  - `--font-sans: var(--font-geist-sans), …` so the loaded Geist face is the one rendered.
  - Dark tokens: `--bg #080b10` (blue-tinted black), `--surface #11161e`, `--surface-2 #1a212b`, `--line #2a3341`, `--ink #e9ebef` (~91% white), `--ink-2 #a9b1be`, `--ink-3 #7f8896`; softened accents `--speak #7f9ee8`, `--success #48b583`, `--review #e29a5a`, `--danger #d98a89`.
  - `--shadow-plate` (thin light top edge + soft drop) on the motion card and the rewrite plate.
  - `.home-motion-number` / `.home-motion-anchor` styles; `.guest-onboarding .home-start-button` becomes a 54px pill.
  - `.guest-preview-original/-rewrite` and `.login-preview-original/-rewrite` become neutral 1px plates.

Contrast on the new dark surfaces (WCAG ratio): ink on surface 15.20, ink on surface-2 13.57, ink-2 on surface 8.40, ink-3 on surface 5.07, ink-3 on surface-2 4.52, speak on speak-soft 6.01, speak on surface 6.88, success on success-soft 5.89, review on review-soft 6.61, danger on danger-soft 6.33, on-accent on accent 16.51 — all clear AA for body text.

**Correction (31 Dec):** after the follow-up trim, `--shadow-plate` was removed — it was defined but never read once #431 and the trim landed, so the motion card and the rewrite plates take the base `--shadow-md` rules. `.home-motion-number` / `.home-motion-anchor` were likewise replaced by `.home-motion-daynum` in #431. `scripts/check-ux-misses.mjs` now fails the build if an orphan token or class reappears.

## Design decisions (taste log)

One-way doors (hard to reverse once shipped):
- 1a. **Anchor = the daily number** (`No. 131`), not the motion title or an illustration. Options: 1a daily number (chosen — it is the brand's daily sequence and matches "huge numerals"), 1b the motion title as a display headline (already the h2), 1c an illustrated/3D object (no asset pipeline in this repo; out of scope).
- 2a. **Keep the "Think in public" lockup** under the wordmark (brand identity) rather than deleting it as an eyebrow. Option 2b: delete it (strict unslop 1 #2).

Two-way doors:
- 3a. **App-level token overrides in `globals.css`** rather than editing the generated `src/app/le-studio.css` (the shared theme says "DO NOT EDIT the copies inside apps"). Option 3b: change the canonical `packages/theme/le-studio.css` and re-sync every app (bigger blast radius, other apps not in this repo).
- 4a. **Accent stays blue (`--speak`)** for selection, the mode pill and focus; the rewrite no longer uses a blue border. Option 4b: a new brand accent (e.g. warm amber) — would need a logo change (the mark is purple).
- 5a. **Pill CTA radius 999px**; option 5b keep the 8px radius (closer to the shared Le Studio button language).
- 6a. **Geist applied via `--font-sans`**; option 6b load Inter instead to match the shared stack name.

Guessed / unverified:
- The softened accent hex values were chosen for AA on the new dark surfaces; a visual QA pass on a real phone is still pending (screenshots were taken in headless Chromium at 390×844).
- `--ink` at `#e9ebef` (~91%) is the compromise between dark rule 5 (~90% white) and AA on `--surface-2`.

## Verification

- Before/after screenshots at 390×844 (dark): home and FrontDoor fallback, taken on openbot-dock with Playwright Chromium against the dev server (no DB configured, so `/` renders the guest home and `/motions` renders the signed-out FrontDoor fallback).
- CI on the branch: verify, e2e, topic-pipeline.
