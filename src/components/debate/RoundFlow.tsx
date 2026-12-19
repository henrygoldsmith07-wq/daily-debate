// The reader-facing flow sheet for a finished debate.
//
// One small table per round: each opposing argument is a row, with the
// learner's answer beside it. Status is written as words, not colour alone,
// so the sheet survives a monochrome display and a screen reader. The whole
// sheet is derived from `roundFlowFor`, the same canonical opportunity layer
// the result's score and weakness use.

import type { ArgGraph, Owner } from "@/lib/argGraph";
import { roundFlowFor } from "@/lib/roundFlow";

export interface RoundFlowProps {
  graph: ArgGraph;
  owner?: Owner;
  opponentName?: string;
}

function statusText(status: "answered" | "dropped" | "no-chance"): string {
  if (status === "answered") return "Answered";
  if (status === "dropped") return "Dropped — left unanswered";
  return "No chance to answer (last round)";
}

export default function RoundFlow({
  graph,
  owner = "a",
  opponentName = "AI opponent",
}: RoundFlowProps) {
  const flow = roundFlowFor(graph, owner);
  const { summary } = flow;

  return (
    <section className="surface-card flex flex-col gap-3 p-4" aria-labelledby="round-flow-heading" data-testid="round-flow">
      <div>
        <p className="text-xs uppercase tracking-wide text-ink3">Round flow — answered and dropped</p>
        <h2 id="round-flow-heading" className="mt-1 text-sm font-semibold">
          Speech by speech, argument by argument
        </h2>
        <p className="mt-1 text-xs leading-5 text-ink3">
          One row per opposing argument. Read down a round to see which points you met and which were left standing.
        </p>
      </div>

      <p className="tabular text-xs text-ink2" data-testid="round-flow-summary">
        {summary.answered} answered · {summary.dropped} dropped · {summary.noChance} with no chance to answer
        {summary.ownClaims > 0
          ? ` · ${summary.ownClaims} of your claims (${summary.unsupportedOwnClaims} without evidence)`
          : ""}
      </p>

      {flow.groups.length === 0 ? (
        <p className="text-xs text-ink3" data-testid="round-flow-empty">
          No argument moves were recorded for this debate, so there is no flow to show.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {flow.groups.map((group) => (
            <div key={group.round} className="flex flex-col gap-2" data-round={group.round}>
              <h3 className="text-xs font-semibold text-ink2">Round {group.round}</h3>
              {group.opponent.length > 0 ? (
                <table className="w-full border-collapse text-left text-xs" data-testid="round-flow-table">
                  <caption className="sr-only">
                    Round {group.round}: {opponentName}&apos;s arguments and your answers
                  </caption>
                  <thead>
                    <tr className="border-b border-[var(--rule)] text-ink3">
                      <th scope="col" className="py-1 pr-3 font-medium">Their argument</th>
                      <th scope="col" className="py-1 font-medium">Your answer</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.opponent.map((row) => (
                      <tr key={row.nodeId} className="border-b border-[var(--rule)]/60 align-top" data-status={row.status} data-testid="round-flow-row">
                        <th scope="row" className="py-2 pr-3 font-normal text-ink2">
                          <span className="text-ink3">{row.kind === "counterclaim" ? "Counterclaim" : "Claim"} · </span>
                          <span className="quoted-text">{row.text}</span>
                        </th>
                        <td className="py-2 text-ink2">
                          <span data-testid={`round-flow-${row.status}`} className="font-medium">{statusText(row.status)}</span>
                          {row.status === "answered" && row.answers.length > 0 ? (
                            <ul className="mt-1 flex flex-col gap-2">
                              {row.answers.map((answer) => (
                                <li key={answer.nodeId}>
                                  <span className="block text-ink3">Round {answer.round}</span>
                                  <span className="quoted-text">&ldquo;{answer.text}&rdquo;</span>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
              {group.own.length > 0 ? (
                <ul className="ml-4 list-disc text-xs text-ink3">
                  {group.own.map((row) => (
                    <li key={row.nodeId} data-testid="round-flow-own-claim">
                      Your claim · <span className="quoted-text">{row.text}</span> — {row.supported ? "evidence attached" : "no evidence attached"}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ))}
        </div>
      )}

      <p className="text-xs leading-5 text-ink3" data-testid="round-flow-note">{flow.note}</p>
    </section>
  );
}
