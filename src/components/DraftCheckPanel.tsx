"use client";

// Pre-submit draft check for the solo debate room: a native disclosure listing
// which observable parts of the argument the current draft already shows,
// computed live from the shared deterministic signals (src/lib/draftCheck.ts)
// as the learner types. Collapsed by default so the composer stays the focus;
// expanding it never blocks or alters sending. The retest-skill row is
// suppressed inside draftCheckFor, so this panel can be mounted in a retest
// debate without cueing the skill under test.

import { DRAFT_CHECK_NOTE, draftCheckFor } from "@/lib/draftCheck";

export default function DraftCheckPanel({
  text,
  opponentText,
  suppressKind = null,
}: {
  /** The current composer text, re-checked on every render. */
  text: string;
  /** The opponent's latest speech, for the engagement row. */
  opponentText: string;
  /** Repair kind of this debate's retest assignment, when it carries one. */
  suppressKind?: string | null;
}) {
  const report = draftCheckFor(text, opponentText, { suppressKind });

  return (
    <details className="rounded-lg border border-[var(--rule)] bg-surface-2 px-3 py-2" data-testid="draft-check">
      <summary className="cursor-pointer text-xs font-medium text-ink2">
        Check my draft before sending
      </summary>
      <div className="mt-2 flex flex-col gap-2">
        <p className="text-xs leading-5 text-ink3">{DRAFT_CHECK_NOTE}</p>
        {report.tooShort ? (
          <p className="text-xs text-ink3" data-testid="draft-check-too-short">
            Write a little more first — the check needs a sentence or two to see.
          </p>
        ) : null}
        <ul className="flex flex-col gap-1.5" aria-label="Draft check results">
          {report.items.map((item) => (
            <li
              key={item.key}
              className="text-xs leading-5 text-ink2"
              data-draft-item={item.key}
              data-observed={item.observed ? "yes" : "no"}
            >
              <span aria-hidden="true" className="mr-1.5 font-semibold">
                {item.observed ? "✓" : "→"}
              </span>
              <span className="sr-only">{item.observed ? "Seen in your draft: " : "Not seen yet: "}</span>
              <span className="font-medium">{item.label}</span>
              {!item.observed ? <span className="text-ink3"> — {item.hint}</span> : null}
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
