// Link previews for the public pages. Next.js replaces a parent's openGraph
// object wholesale when a page sets its own, so a page that wants its own
// preview has to repeat the site name and type — one helper keeps them in step.
// Pure module: no server-only imports, so the shape is unit-testable.

export const SHARE_SITE_NAME = "Daily Debate";

export function sharePreview(title: string, description: string, path: string) {
  return {
    openGraph: {
      type: "website" as const,
      siteName: SHARE_SITE_NAME,
      title,
      description,
      url: path,
    },
    twitter: {
      card: "summary" as const,
      title,
      description,
    },
  };
}
