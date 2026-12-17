// Downloadable practice record for a finished debate.
//
// Kialo Edu lets a learner export a discussion as plain text, with the sources
// gathered into a separate reference list; DebateOwl lets a learner export
// saved prep work. Daily Debate already keeps every finished debate in History,
// but a learner could only read it inside the app or copy a short feedback
// blurb. This module produces a self-contained .txt record so the debate can be
// kept, read offline or used as speech notes.
//
// Every line is derived from the same canonical data the result screen reads:
// the argument graph, the result snapshot and the deduplicated source list. It
// adds no score, no model call and no new claim about the learner's ability.
// Pure text building; the only browser-touching function is downloadTextFile.

import type { ArgGraph } from "./argGraph";
import { sourcesForDebate } from "./debateSources";
import { roundFlowFor, type RoundFlowReport } from "./roundFlow";

/** Structural subset of ReplayView this formatter needs, kept local so lib stays independent of components. */
export interface DebateRecordInput {
  view: {
    performanceScore: number;
    totalScore: number;
    bonusXP?: number;
    honestyNote?: string | null;
    repaired: boolean;
    argGraph: ArgGraph | null;
    snapshot: {
      highlight: { headline: string; evidence: string } | null;
      weakness: { headline: string; whyItMatters: string } | null;
      goalOutcome: { demonstrated: boolean | null; detail: string | null; provenance?: string | null } | null;
      uncertainty: string[];
    } | null;
    summary?: { overallFeedback: string; strengths: string[]; improvements: string[] } | null;
  };
  motion: { title?: string | null; prompt?: string | null; date?: string | null };
  /** Human label of the debate format, from formatLabelFor(). */
  formatLabel: string;
  side?: "for" | "against" | null;
  /** The retest verdict, revealed only after the debate. */
  retest?: { outcome: string; skillLabel: string; detail: string } | null;
}

const HONESTY_FOOTER =
  "This record is a practice artefact. Performance, flow marks and coaching lines are deterministic " +
  "observations from this one debate, not a validated measure of reasoning ability. Continue-training " +
  "movement is the only evidence that a skill changed.";

function heading(title: string): string[] {
  return [title, "-".repeat(title.length)];
}

function sideLabel(side: DebateRecordInput["side"]): string {
  if (side === "for") return "For";
  if (side === "against") return "Against";
  return "Not recorded";
}

/** One readable line per opposing / own graph point, in round order. */
export function flowLines(flow: RoundFlowReport): string[] {
  const lines: string[] = [];
  for (const group of flow.groups) {
    lines.push(`Round ${group.round}`);
    for (const row of group.opponent) {
      const status =
        row.status === "answered"
          ? `ANSWERED${row.answers.length ? ` (your reply in round ${row.answers[0].round})` : ""}`
          : row.status === "dropped"
            ? "DROPPED - you had a later turn and did not answer it"
            : "NO CHANCE TO ANSWER - final round, not counted against you";
      lines.push(`  Their ${row.kind}: ${row.text}`);
      lines.push(`    ${status}`);
      for (const answer of row.answers) {
        lines.push(`    Your answer: ${answer.text}`);
      }
    }
    for (const row of group.own) {
      lines.push(`  Your claim: ${row.text}`);
      lines.push(`    ${row.supported ? "Support attached" : "No supporting evidence attached"}`);
    }
    lines.push("");
  }
  const s = flow.summary;
  lines.push(
    `Flow summary: ${s.opportunities} chances to answer, ${s.answered} answered, ${s.dropped} dropped, ` +
      `${s.noChance} shown but not scored. ${s.unsupportedOwnClaims} of ${s.ownClaims} of your claims lacked attached support.`,
  );
  lines.push(flow.note);
  return lines;
}

/** Build the whole plain-text record. No HTML, no model text invented by this module. */
export function debateRecordText(input: DebateRecordInput): string {
  const { view, motion, formatLabel, side, retest } = input;
  const snapshot = view.snapshot;
  const lines: string[] = ["DAILY DEBATE - PRACTICE RECORD", "==============================", ""];

  lines.push(...heading("The debate"));
  lines.push(`Motion: ${motion.title?.trim() || "Not recorded"}`);
  if (motion.prompt?.trim()) lines.push(`Prompt: ${motion.prompt.trim()}`);
  lines.push(`Date: ${motion.date?.trim() || "Not dated"}`);
  lines.push(`Format: ${formatLabel}`);
  lines.push(`Your side: ${sideLabel(side)}`);
  lines.push("");

  lines.push(...heading("Performance"));
  lines.push(`Performance: ${view.performanceScore}/100`);
  lines.push(`Experience: +${view.totalScore + (view.bonusXP ?? 0)} XP`);
  if (view.honestyNote?.trim()) lines.push(view.honestyNote.trim());
  if (snapshot?.uncertainty?.length) {
    for (const note of snapshot.uncertainty) lines.push(`Read with care: ${note}`);
  }
  lines.push("");

  const goal = snapshot?.goalOutcome;
  if (goal?.detail?.trim()) {
    lines.push(...heading("Your coaching goal"));
    const mark = goal.demonstrated === true ? "[seen]" : goal.demonstrated === false ? "[not seen]" : "[not judged]";
    lines.push(`${mark} ${goal.detail.trim()}`);
    if (goal.provenance?.trim()) lines.push(goal.provenance.trim());
    lines.push("");
  }

  if (retest) {
    lines.push(...heading("Repair retest - revealed after the debate"));
    lines.push(`${retest.outcome}: ${retest.skillLabel} - ${retest.detail}`);
    lines.push("");
  }

  if (snapshot?.highlight) {
    lines.push(...heading("You did well"));
    lines.push(snapshot.highlight.headline);
    lines.push(snapshot.highlight.evidence);
    lines.push("");
  }

  if (snapshot?.weakness) {
    lines.push(...heading("Main weakness"));
    lines.push(snapshot.weakness.headline);
    lines.push(snapshot.weakness.whyItMatters);
    lines.push(`Repair: ${view.repaired ? "completed for this debate" : "not yet completed"}`);
    lines.push("");
  }

  const flow = view.argGraph ? roundFlowFor(view.argGraph) : null;
  if (flow && flow.groups.length > 0) {
    lines.push(...heading("Round flow"));
    lines.push(...flowLines(flow));
    lines.push("");
  }

  const summary = view.summary;
  if (summary && (summary.overallFeedback?.trim() || summary.strengths.length || summary.improvements.length)) {
    lines.push(...heading("Generated feedback - not a measurement"));
    if (summary.overallFeedback?.trim()) lines.push(summary.overallFeedback.trim());
    if (summary.strengths.length) {
      lines.push("Strengths:");
      for (const item of summary.strengths) lines.push(`  - ${item}`);
    }
    if (summary.improvements.length) {
      lines.push("To improve:");
      for (const item of summary.improvements) lines.push(`  - ${item}`);
    }
    lines.push("");
  }

  const sources = sourcesForDebate(view.argGraph);
  lines.push(...heading("Sources - reference list, not fact-checked"));
  if (sources.length === 0) {
    lines.push("No sources were attached to this debate.");
  } else {
    sources.forEach((source, index) => {
      const owners = source.owners.map((owner) => (owner === "a" ? "You" : owner === "b" ? "Your partner" : "Opponent")).join(", ");
      lines.push(`${index + 1}. ${source.name}${source.homepage ? ` - ${source.homepage}` : ""}`);
      lines.push(`   Used by ${source.usedBy} point(s); cited by: ${owners || "unknown side"}.`);
    });
  }
  lines.push("");

  lines.push(...heading("About this record"));
  lines.push(HONESTY_FOOTER);
  return `${lines.join("\n").trimEnd()}\n`;
}

/** Safe, stable filename. Motion text is never used, so untrusted graph text cannot shape the path. */
export function debateRecordFilename(date?: string | null, side?: string | null): string {
  const day = date && /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : "record";
  const sidePart = side === "for" ? "for" : side === "against" ? "against" : "side-not-recorded";
  return `daily-debate-${day}-${sidePart}.txt`;
}

/** Client-only: hand the record to the browser as a downloaded text file. */
export function downloadTextFile(text: string, filename: string): void {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking on the next tick lets the browser start the download first.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
