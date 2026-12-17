// The assessment rules, visible in the room before the first answer.
//
// A native <details> disclosure keeps the room compact and works with the
// keyboard and a screen reader without custom state. The copy comes entirely
// from `publishedRulesForFormat`, which reads the canonical skill taxonomy and
// the same measurement-honesty note the result will use, so what is promised
// here cannot disagree with what is applied later.

import { publishedRulesForFormat } from "@/lib/assessmentCriteria";

export default function AssessmentCriteria({ format }: { format: unknown }) {
  const rules = publishedRulesForFormat(format);
  return (
    <details
      className="rounded-lg border border-[var(--rule)] bg-surface-2 px-3 py-2 text-xs leading-5 text-ink2"
      data-testid="published-assessment-rules"
      data-confidence={rules.confidence}
      data-fingerprint={rules.fingerprint}
    >
      <summary className="cursor-pointer font-medium text-ink">
        How you&apos;ll be assessed — before you speak
      </summary>
      <div className="mt-2 flex flex-col gap-2">
        <p>{rules.intro}</p>
        <ul className="ml-4 list-disc">
          {rules.criteria.map((criterion) => (
            <li key={criterion.key} data-criterion={criterion.key}>
              <span className="font-medium">{criterion.label}</span> — {criterion.counts}
            </li>
          ))}
        </ul>
        {rules.formatNote ? (
          <p data-testid="published-format-caveat">{rules.formatNote}</p>
        ) : null}
        <p className="text-ink3">{rules.baseline}</p>
      </div>
    </details>
  );
}
