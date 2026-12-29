// The "How your reasoning has changed" range is a filter: it belongs in the
// URL so a filtered view can be reloaded, bookmarked and shared (unslop
// part 5, rule 3). One place defines the accepted values.

export const DNA_RANGES = ["all", "6", "3"] as const;
export type DnaRange = (typeof DNA_RANGES)[number];

export const DEFAULT_DNA_RANGE: DnaRange = "all";

/** The range named by a `?range=` query value, or null when absent or invalid. */
export function dnaRangeFromSearch(search: string): DnaRange | null {
  const value = new URLSearchParams(search).get("range");
  return value && (DNA_RANGES as readonly string[]).includes(value) ? (value as DnaRange) : null;
}

/** The search string with `range` set; the default "all" removes the key. */
export function dnaRangeSearch(search: string, range: DnaRange): string {
  const params = new URLSearchParams(search);
  if (range === DEFAULT_DNA_RANGE) params.delete("range");
  else params.set("range", range);
  const out = params.toString();
  return out ? `?${out}` : "";
}
