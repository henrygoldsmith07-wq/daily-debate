/**
 * A reference list for a finished debate.
 *
 * Kialo Edu's "Sources" behaviour gathers the citations attached to individual
 * claims into one list, so a reader can see where the information came from
 * without re-reading the discussion. This adapts that idea to Daily Debate's
 * own argument graph: every citation is data already extracted from the
 * learner's and opponent's contributions, and nothing here adds a fact-check
 * or a claim about the source's quality.
 *
 * Pure and local. Duplicate citations collapse to one entry with the count of
 * distinct graph points that used them. A homepage is included only when it is
 * an absolute http(s) URL — model-supplied text is untrusted, so a malformed or
 * script-like value is shown as a plain name instead of becoming a link.
 */

import type { ArgGraph, Owner } from "./argGraph";

export interface DebateSource {
  name: string;
  homepage: string | null;
  /** Distinct argument-graph points that cite this source. */
  usedBy: number;
  /** Sides that cited it, in a stable order. */
  owners: Owner[];
}

const OWNER_ORDER: Record<Owner, number> = { a: 0, b: 1, ai: 2 };

function safeHomepage(value: string | undefined): string | null {
  if (!value || !value.trim()) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function sourcesForDebate(graph: ArgGraph | null | undefined): DebateSource[] {
  if (!graph?.nodes?.length) return [];
  const byKey = new Map<
    string,
    { name: string; homepage: string | null; pointIds: Set<string>; owners: Set<Owner> }
  >();
  for (const node of graph.nodes) {
    for (const citation of node.citations ?? []) {
      const name = citation?.sourceName?.trim();
      if (!name) continue;
      const homepage = safeHomepage(citation.homepage);
      const key = `${name.toLocaleLowerCase()}|${homepage ?? ""}`;
      let entry = byKey.get(key);
      if (!entry) {
        entry = { name, homepage, pointIds: new Set(), owners: new Set() };
        byKey.set(key, entry);
      }
      entry.pointIds.add(node.id);
      entry.owners.add(node.owner);
    }
  }
  return [...byKey.values()]
    .map((entry) => ({
      name: entry.name,
      homepage: entry.homepage,
      usedBy: entry.pointIds.size,
      owners: [...entry.owners].sort((a, b) => OWNER_ORDER[a] - OWNER_ORDER[b]),
    }))
    .sort((a, b) => b.usedBy - a.usedBy || a.name.localeCompare(b.name));
}
