import type { MetadataRoute } from "next";
import { siteOrigin } from "@/lib/siteOrigin";

// The public, indexable pages, verified by requesting each route signed out:
// these return 200 for a guest. /motions, /leaderboard and
// /political-identifier redirect to the sign-in wall (307), so they are
// deliberately absent, along with the signed-in app surfaces, admin consoles
// and API routes. No per-page dates are emitted: these routes carry no
// honest date, and an invented one would misreport freshness to crawlers.
export default function sitemap(): MetadataRoute.Sitemap {
  const origin = siteOrigin();
  const paths = [
    "/",
    "/schools",
    "/metrics",
    "/research",
    "/benchmark",
    "/explore",
    "/privacy",
    "/terms",
  ];
  return paths.map((path) => ({ url: `${origin}${path}` }));
}
