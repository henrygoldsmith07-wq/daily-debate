import { siteOrigin } from "./siteOrigin";
import { HOME_DESCRIPTION } from "./homeMetadata";

/**
 * Site-level structured data for the root layout: the site's name and the
 * publisher every page belongs to. The /schools page already carries its own
 * FAQPage and SoftwareApplication; this is the site entity itself, so a search
 * engine can name the site ("Daily Debate") and tie the public pages to one
 * publisher instead of inferring it from the title template.
 *
 * Only facts the site already states: the name, the origin, the home
 * description and the icon that ships in /public. No address, founding date or
 * social profiles — none of those exist to claim.
 *
 * Pure: the origin is injected so tests never depend on the environment.
 */
export function siteStructuredData(origin: string = siteOrigin()) {
  const url = `${origin}/`;
  return [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Daily Debate",
      url,
      description: HOME_DESCRIPTION,
      inLanguage: "en-GB",
      publisher: { "@type": "Organization", name: "Daily Debate", url },
    },
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Daily Debate",
      url,
      logo: `${origin}/icon-512.png`,
    },
  ];
}
