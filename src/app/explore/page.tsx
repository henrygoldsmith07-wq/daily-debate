import Link from "next/link";
import AppShell from "@/components/AppShell";
import PageHeader from "@/components/PageHeader";
import ExploreCard from "@/components/ExploreCard";
import { getCurrentUser } from "@/lib/currentViewer";
import { listExplore } from "@/lib/explore";
import { sharePreview } from "@/lib/sharePreview";

export const dynamic = "force-dynamic";

const EXPLORE_DESCRIPTION =
  "Finished debates their debaters chose to share. Read both sides, then vote on who argued better.";

export const metadata = {
  title: "Explore",
  description: EXPLORE_DESCRIPTION,
  ...sharePreview("Explore debates · Daily Debate", EXPLORE_DESCRIPTION, "/explore"),
};

export default async function ExplorePage() {
  const user = await getCurrentUser();
  let items: Awaited<ReturnType<typeof listExplore>> = [];
  let failed = false;
  try {
    items = await listExplore(user?.id ?? null);
  } catch (error) {
    console.error("explore list failed:", error);
    failed = true;
  }

  return (
    <AppShell width="narrow">
      <PageHeader
        eyebrow="Explore"
        title="Debates people published"
        description="Finished debates their debaters chose to share. Read both sides, then vote on who argued better."
      />
      {failed ? (
        <p className="surface-card p-5 text-sm text-ink2" role="alert">Explore could not load right now. Try again in a moment.</p>
      ) : items.length === 0 ? (
        <section className="surface-card p-6 text-sm text-ink2" data-testid="explore-empty">
          <p className="font-semibold text-ink">Nothing published yet.</p>
          <p className="mt-1">
            Finish a debate and choose &ldquo;Publish to Explore&rdquo; on its result, or play someone in{" "}
            <Link href="/pvp" className="underline">Player vs Player</Link> and both agree to share it.
          </p>
          <Link href="/" className="btn btn-primary mt-4 inline-block px-4 py-3 text-sm">
            Try today&apos;s motion <span aria-hidden="true">→</span>
          </Link>
          <p className="mt-2 text-xs text-ink3">
            Three rounds against an AI opponent, about four minutes. No account needed to try it.
          </p>
        </section>
      ) : (
        <>
          <div className="explore-feed" data-testid="explore-feed">
            {items.map((item) => (
              <ExploreCard key={`${item.kind}-${item.id}`} item={item} signedIn={Boolean(user)} />
            ))}
          </div>
          {!user ? (
            <section className="surface-card mt-5 p-5" aria-labelledby="explore-your-turn" data-testid="explore-your-turn">
              <h2 id="explore-your-turn" className="text-lg font-semibold">Your turn</h2>
              <p className="mt-2 text-sm text-ink2">
                Three rounds against an AI opponent, about four minutes. No account needed to try it.
              </p>
              <Link href="/" className="btn btn-primary mt-4 inline-block px-4 py-3 text-sm">
                Try today&apos;s motion <span aria-hidden="true">→</span>
              </Link>
            </section>
          ) : null}
        </>
      )}
    </AppShell>
  );
}
