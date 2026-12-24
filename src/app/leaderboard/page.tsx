import { createClient } from "@/lib/backend/server";
import { getFactorRatings } from "@/lib/ratings";
import AppShell from "@/components/AppShell";
import PageHeader from "@/components/PageHeader";
import RatingBreakdown from "@/components/RatingBreakdown";
import { getCurrentUser, getProfileSummary } from "@/lib/currentViewer";
import UiIcon from "@/components/UiIcon";

export const metadata = {
  title: "Points leaderboard",
  description:
    "Ordered by total training points earned across solo debates and PvP matches. Points reflect participation and practice activity, not validated debating ability.",
};

export default async function LeaderboardPage() {
  const db = await createClient();
  const user = await getCurrentUser();

  // The table, the signed-in player's ratings and their own summary are
  // independent reads: one round-trip instead of three sequential ones.
  const [{ data: profiles }, ratings, mine] = await Promise.all([
    db
      .from("profiles")
      .select("id, username, total_points, level, current_streak")
      .order("total_points", { ascending: false })
      .limit(50),
    user ? getFactorRatings(db, user.id) : Promise.resolve(null),
    user ? getProfileSummary(user.id) : Promise.resolve(null),
  ]);
  const list = profiles ?? [];

  // Absolute rank for the signed-in player, even when they sit outside the
  // top 50 shown in the table. Inside the table the row's own position is
  // the rank; outside it, one count query gives the absolute position.
  let yourRank: number | null = null;
  if (user && mine) {
    const tableIndex = list.findIndex((profile) => profile.id === user.id);
    if (tableIndex >= 0) {
      yourRank = tableIndex + 1;
    } else {
      const { count } = await db
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .gt("total_points", mine.total_points);
      yourRank = (count ?? 0) + 1;
    }
  }

  return (
    <AppShell width="narrow">
      <PageHeader
        eyebrow="Practice activity"
        title="Points leaderboard"
        description="Ordered by total training points earned across solo debates and PvP matches. Points reflect participation and practice activity, not validated debating ability."
        actions={yourRank !== null && <span className="pill tabular">Points position #{yourRank}</span>}
      />
      {ratings && <RatingBreakdown ratings={ratings} />}
      {/* Every other table in the app wraps in overflow-x-auto: a wide table
          must scroll, never clip. overflow-hidden cut the Streak and Points
          columns off at phone width with no way to read them. */}
      <div className="surface-card overflow-x-auto">
        {list.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink3">
            No players yet. Finish a debate to appear here.
          </p>
        ) : (
          <table className="w-full text-sm">
            <caption className="sr-only">Global practice leaderboard ordered by total training points</caption>
            <thead>
              <tr className="border-b border-[var(--rule)] text-left text-xs uppercase tracking-wide text-ink3">
                <th scope="col" className="px-4 py-3">#</th>
                <th scope="col" className="px-4 py-3">Player</th>
                <th scope="col" className="px-4 py-3">Level</th>
                <th scope="col" className="px-4 py-3">Streak</th>
                <th scope="col" className="px-4 py-3 text-right">Points</th>
              </tr>
            </thead>
            <tbody>
              {list.map((profile, index) => {
                const isYou = profile.id === user?.id;
                return (
                  <tr
                    key={profile.id}
                    className={`tabular border-b border-[var(--rule)] last:border-0 ${
                      isYou ? "bg-[var(--accent-soft)]" : ""
                    }`}
                  >
                    <td className="px-4 py-3 text-ink3">{index + 1}</td>
                    <td className="px-4 py-3 [overflow-wrap:anywhere]">
                      {profile.username ?? "Anonymous"}
                      {isYou && (
                        <span className="ml-2 text-xs text-[var(--accent)]">you</span>
                      )}
                    </td>
                    <td className="px-4 py-3">{profile.level}</td>
                    <td className="px-4 py-3 tabular"><span className="inline-flex items-center gap-1"><UiIcon name="flame" className="h-3.5 w-3.5 text-ink3" />{profile.current_streak}</span></td>
                    <td className="px-4 py-3 text-right font-medium">{profile.total_points}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </AppShell>
  );
}
