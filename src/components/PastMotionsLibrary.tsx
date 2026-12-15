import Link from "next/link";
import PastMotionStart from "./PastMotionStart";
import { filterPastMotions, PAST_MOTION_FILTER_LIMIT, pastMotionCategories, type PastMotion } from "@/lib/pastMotions";

/**
 * The last 30 daily motions with keyword and category filters, adapted from
 * Kialo Edu's topic library (search by keyword, filter by subject/category).
 * A plain GET form keeps the filter in the URL, so it survives a reload and
 * works without client JavaScript.
 */
export default function PastMotionsLibrary({
  motions,
  query = "",
  category = "",
}: {
  motions: readonly PastMotion[];
  query?: string;
  category?: string;
}) {
  const categories = pastMotionCategories(motions);
  // An unknown category in the URL falls back to "All" rather than showing an
  // empty list next to a form that appears to be unfiltered.
  const selectedCategory = categories.find((c) => c.toLowerCase() === category.trim().toLowerCase()) ?? "";
  const visible = filterPastMotions(motions, { query, category: selectedCategory });
  const filtered = query.trim() !== "" || category.trim() !== "";

  return (
    <>
      <form method="get" role="search" className="surface-card mb-4 flex flex-wrap items-end gap-3 p-4" data-testid="past-motions-filter">
        <div className="min-w-0 flex-1">
          <label htmlFor="motion-query" className="block text-xs font-semibold text-ink3">Search motions</label>
          <input
            id="motion-query"
            name="q"
            type="search"
            defaultValue={query}
            maxLength={PAST_MOTION_FILTER_LIMIT}
            autoComplete="off"
            placeholder="Keyword in a motion or category"
            className="mt-1 w-full rounded border border-[var(--line)] bg-transparent px-2 py-1.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor="motion-category" className="block text-xs font-semibold text-ink3">Category</label>
          <select
            id="motion-category"
            name="category"
            defaultValue={selectedCategory}
            className="mt-1 rounded border border-[var(--line)] bg-transparent px-2 py-1.5 text-sm"
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-primary px-3 py-1.5 text-xs">Filter</button>
        {filtered && (
          <Link href="/motions" className="text-xs underline underline-offset-2">Clear</Link>
        )}
      </form>

      <p className="mb-3 text-xs text-ink3" role="status" data-testid="past-motions-count">
        {filtered ? `Showing ${visible.length} of ${motions.length} motions` : `${motions.length} motions`}
      </p>

      {visible.length === 0 ? (
        <div className="surface-card p-5">
          <p className="text-sm text-ink3">No past motions match that search.</p>
          <Link href="/motions" className="mt-1 inline-block text-sm underline underline-offset-2">Clear the filter</Link>
        </div>
      ) : (
        <ol className="flex flex-col gap-3" data-testid="past-motions">
          {visible.map((motion) => (
            <li key={motion.id} className="surface-card flex flex-wrap items-center justify-between gap-3 p-4" data-testid="past-motion">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-ink3 tabular">
                  {motion.day}
                  {motion.category ? ` · ${motion.category}` : ""}
                  {motion.debated ? " · Debated" : ""}
                </p>
                <p className="mt-0.5 text-sm font-semibold">{motion.title}</p>
              </div>
              <PastMotionStart topicId={motion.id} activeDebateId={motion.activeDebateId} />
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
