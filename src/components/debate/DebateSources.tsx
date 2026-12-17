"use client";

import type { DebateSource } from "@/lib/debateSources";

/**
 * The compact reference list shown in a finished debate's full analysis.
 * Presentation only: `debateSources.ts` owns extraction, deduplication and
 * URL safety, so this component never has to judge untrusted text.
 */
export default function DebateSources({ sources }: { sources: DebateSource[] }) {
  if (sources.length === 0) return null;
  return (
    <div data-testid="debate-sources">
      <p className="text-xs uppercase tracking-wide text-ink3">Sources in this debate</p>
      <ul className="mt-1 list-inside list-disc text-sm text-ink3">
        {sources.map((source) => (
          <li key={`${source.name}|${source.homepage ?? ""}`}>
            {source.homepage ? (
              <a href={source.homepage} target="_blank" rel="noreferrer noopener" className="font-medium text-ink hover:underline">
                {source.name}
              </a>
            ) : (
              <span className="font-medium text-ink">{source.name}</span>
            )}{" "}
            <span className="text-xs">· cited in {source.usedBy} {source.usedBy === 1 ? "point" : "points"}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-ink3">Names and links come from the debate transcript; the list is not a fact-check.</p>
    </div>
  );
}
