import type { MetadataRoute } from "next";
import { siteOrigin } from "@/lib/siteOrigin";

// Crawler rules. The public pages are indexable; the API and the admin
// consoles are not. The admin surfaces also gate every request server-side
// (src/lib/adminAccess.ts); these rules additionally keep their URLs out of
// search indexes. Auth walls (/login, /political-identifier) stay crawlable
// on purpose and carry a noindex meta instead, so the directive is seen.
export default function robots(): MetadataRoute.Robots {
  const origin = siteOrigin();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/corpus-admin", "/analytics", "/ops-health", "/shadow-validation"],
    },
    sitemap: `${origin}/sitemap.xml`,
  };
}
