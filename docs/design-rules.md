# Design rules — unslop UI

Henry's UI unslop rules (24 Dec 2026), from @gkurttech's "How to unslop your UI, part 1 — 10 things that make an interface look AI-generated, and how to fix each one" (https://x.com/gkurttech/status/2136014514784989589). Every screen we build or improve follows them.

1. **No coloured left borders.** No coloured accent bar on the left of a card, list row, callout or alert. Use spacing, weight, a neutral border or a plain background instead.
2. **Delete extra text.** Cut every word that does not help the user act or understand: helper sentences that repeat the label, eyebrows, subtitles under headings, "please note", filler.
3. **Never nest modals.** A dialog opened from inside a dialog is a slop tell. Use one layer: inline expansion, a popover, a separate page or a sheet.
4. **Write plain copy.** Short, concrete, human words. No jargon, no marketing voice ("seamlessly", "effortlessly", "unlock", "supercharge"), no exclamation marks. Say what the thing does and what happens next.
5. **Critique it, then delete more.** After the first pass, review the screen like a picky designer: name what is unnecessary and remove it. Repeat until nothing is left that does not earn its place.
6. **Badges are for exceptions.** Status pills, chips and badges only for the unusual state. Normal states are plain text; a badge on everything means nothing.
7. **No layout shift.** Reserve space for images, fonts, async data and banners (fixed aspect boxes, skeletons with the final size, `font-display` handling) so nothing jumps when content loads.
8. **Make the full row clickable.** A list row is one target — the whole row is the link or button (with hover/focus state), not a small "View" button repeated on the right.
9. **Study real apps.** Copy the patterns of real, well-made products in the niche (Linear, Stripe, Notion, Vercel, Apple, etc.) — spacing, type scale, table density, empty states — instead of inventing a look.
10. **Use one skeleton.** One loading skeleton style across the app (same shape language, same shimmer or none, same radius), matching the real content's layout — not a different placeholder per screen.

## Where this repo enforces them

- `src/app/unslopUiGuards.test.ts` — every `border-left` declaration in `globals.css` and `today.css` must be neutral (`var(--line)`); the Explore side label is plain text, not a pill; the Explore card is one stretched link with the vote controls above it.
- `src/components/Skeleton.tsx` — the single skeleton used by every `loading.tsx`.
- `src/components/ExploreCard.tsx` — the whole card opens the debate; the vote controls stay clickable above the stretched title link.
