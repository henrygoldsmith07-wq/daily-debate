import { SPRINT_ESTIMATE_MINUTES } from "./sprint";

/**
 * The home page's search and link-preview copy. Pure strings in their own
 * module so the layout can import them without pulling next/font into tests,
 * and so the title and description can be asserted directly.
 *
 * The title names what the product is (the brand alone told a searcher
 * nothing); the description says what a visitor does, how long it takes, and
 * that trying it needs no account — all facts the guest home states.
 */
export const HOME_TITLE = `Daily Debate — a ${SPRINT_ESTIMATE_MINUTES}-minute daily debate practice`;

export const HOME_DESCRIPTION = `Argue a motion against an AI opponent, get one weakness to fix, and rewrite that move — about ${SPRINT_ESTIMATE_MINUTES} minutes a day. Free, no account needed to try.`;

export const HOME_KEYWORDS = [
  "debate practice",
  "critical thinking",
  "argument coaching",
  "evidence",
  "AI opponent",
  "debate club",
];
