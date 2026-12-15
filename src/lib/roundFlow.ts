// Round flow: a per-round answering ledger for a finished debate.
//
// Comparable debate tools (The Debate Prep's flow editor, DebateOwl's flow
// sheet, Debate Ladder's "track the flow" guidance) all make the same promise:
// show each opposing argument alongside whether it was answered, so a gap is
// obvious at a glance. Daily Debate already records that structure in the
// argument graph, but the result only showed a raw node list and separate
// tracking cards — the reader had to reconstruct the exchange by hand.
//
// This module is the single derivation of the ledger. Every status comes from
// the canonical opportunity layer in `opportunity.ts`, which is also what the
// score, the main weakness and drop detection use. A row can therefore never
// claim "dropped" where the result's rebuttal coverage claims it was answered.
//
// Pure: no I/O, no model calls, no learner data.

import { opponentClaimNodes, type ArgGraph, type ArgNode, type Owner } from "./argGraph";
import {
  eligibleOpponentMoves,
  isValidRebuttalTarget,
  isValidRebuttalResponse,
  rebuttalCoverageFor,
  unsupportedOwnedBy,
  userAnsweredIds,
} from "./opportunity";

export type FlowStatus = "answered" | "dropped" | "no-chance";

export interface FlowAnswer {
  nodeId: string;
  round: number;
  text: string;
}

export interface OpponentFlowRow {
  nodeId: string;
  round: number;
  kind: ArgNode["kind"];
  text: string;
  status: FlowStatus;
  /** The learner nodes that validly answered this move, in round order. */
  answers: FlowAnswer[];
}

export interface OwnClaimFlowRow {
  nodeId: string;
  round: number;
  text: string;
  /** False when the canonical unsupported-claim set flags this claim. */
  supported: boolean;
}

export interface RoundFlowGroup {
  round: number;
  opponent: OpponentFlowRow[];
  own: OwnClaimFlowRow[];
}

export interface RoundFlowSummary {
  /** Eligible opposing arguments the learner had a later turn to answer. */
  opportunities: number;
  answered: number;
  dropped: number;
  /** Final-round opposing arguments with no later turn — never scored. */
  noChance: number;
  /** Canonical rebuttal coverage, or null when there was no opportunity. */
  coverage: number | null;
  ownClaims: number;
  unsupportedOwnClaims: number;
}

export interface RoundFlowReport {
  groups: RoundFlowGroup[];
  summary: RoundFlowSummary;
  /** Honesty line shared with the rendered sheet and its tests. */
  note: string;
}

export const ROUND_FLOW_NOTE =
  "Marks come from the same argument graph that produced this result, not from a model judging your wording. " +
  "An opposing point in the last round, with no later turn to answer it, is shown but not counted against you.";

/**
 * Valid answers to one opposing move, read through the same validators the
 * canonical answered-id set uses. Explicit targets count only on rebuttal
 * nodes; edges count only when both ends pass `isValidRebuttalResponse`.
 */
function answersFor(graph: ArgGraph, targetId: string, owner: Owner): FlowAnswer[] {
  const answers: FlowAnswer[] = [];
  const seen = new Set<string>();
  const add = (id: string) => {
    if (seen.has(id)) return;
    const node = graph.nodes.find((n) => n.id === id);
    if (!node) return;
    seen.add(id);
    answers.push({ nodeId: node.id, round: node.round, text: node.text });
  };

  for (const edge of graph.edges) {
    if (edge.to === targetId && isValidRebuttalResponse(graph, edge.from, edge.to, edge.relation, owner)) {
      add(edge.from);
    }
  }
  for (const node of graph.nodes) {
    if (node.owner !== owner || node.kind !== "rebuttal") continue;
    for (const target of node.targets ?? []) {
      if (target === targetId && isValidRebuttalTarget(graph, target, owner, node.round)) add(node.id);
    }
  }
  return answers.sort((a, b) => a.round - b.round || a.nodeId.localeCompare(b.nodeId));
}

/**
 * Build the answering ledger. `owner` is the side being taught ("a" in a solo
 * debate); every other owner is the opposing side.
 */
export function roundFlowFor(graph: ArgGraph, owner: Owner = "a"): RoundFlowReport {
  const coverage = rebuttalCoverageFor(graph, owner);
  const answeredIds = userAnsweredIds(graph, owner);
  const eligibleIds = new Set(eligibleOpponentMoves(graph, owner).map((n) => n.id));
  const unsupported = new Set(unsupportedOwnedBy(graph, owner));

  const opponentRows: OpponentFlowRow[] = opponentClaimNodes(graph, owner)
    .map((node) => {
      const answers = answersFor(graph, node.id, owner);
      const status: FlowStatus = answeredIds.has(node.id)
        ? "answered"
        : eligibleIds.has(node.id)
          ? "dropped"
          : "no-chance";
      return {
        nodeId: node.id,
        round: node.round,
        kind: node.kind,
        text: node.text,
        status,
        answers,
      };
    })
    .sort((a, b) => a.round - b.round || a.nodeId.localeCompare(b.nodeId));

  const ownRows: OwnClaimFlowRow[] = graph.nodes
    .filter((n) => n.owner === owner && n.kind === "claim")
    .map((n) => ({ nodeId: n.id, round: n.round, text: n.text, supported: !unsupported.has(n.id) }))
    .sort((a, b) => a.round - b.round || a.nodeId.localeCompare(b.nodeId));

  const rounds = [...new Set([...opponentRows, ...ownRows].map((row) => row.round))].sort((a, b) => a - b);
  const groups: RoundFlowGroup[] = rounds.map((round) => ({
    round,
    opponent: opponentRows.filter((row) => row.round === round),
    own: ownRows.filter((row) => row.round === round),
  }));

  return {
    groups,
    summary: {
      opportunities: coverage.opportunities,
      answered: coverage.answeredIds.length,
      dropped: coverage.unmatchedIds.length,
      noChance: opponentRows.length - coverage.opportunities,
      coverage: coverage.value,
      ownClaims: ownRows.length,
      unsupportedOwnClaims: ownRows.filter((row) => !row.supported).length,
    },
    note: ROUND_FLOW_NOTE,
  };
}
