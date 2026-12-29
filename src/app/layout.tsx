import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { siteOrigin } from "@/lib/siteOrigin";
import { HOME_DESCRIPTION, HOME_KEYWORDS, HOME_TITLE } from "@/lib/homeMetadata";
import { siteStructuredData } from "@/lib/structuredData";
import "./globals.css";
import "./today.css";
import "./design-pass.css";
import { THEME_BOOTSTRAP } from "@/lib/themeBootstrap";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Absolute origin for every relative metadata URL (notably the share
  // card images on /s), resolved like the reset email resolves it.
  metadataBase: new URL(siteOrigin()),
  title: {
    default: HOME_TITLE,
    template: "%s · Daily Debate",
  },
  description: HOME_DESCRIPTION,
  keywords: HOME_KEYWORDS,
  // iOS ignores an SVG apple-touch-icon and falls back to a screenshot of the
  // page, so the Home Screen icon (which iOS push reminders require) points at
  // the shipped 192px PNG instead. The browser tab icon stays the SVG logo.
  icons: {
    icon: "/logo.svg",
    apple: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    siteName: "Daily Debate",
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    // No default image on purpose: the only generated card (/api/share-image)
    // depicts a specific result, and a bare link must not preview as a result
    // nobody argued. The shared-result page sets its own per-result image.
  },
};

export const viewport: Viewport = {
  themeColor: "#0a0b11",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // The pre-paint scripts intentionally change only this element's theme
    // and accessibility attributes. Descendant hydration stays checked.
    <html lang="en" className={`dark ${geistSans.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Apply stored reader preferences before first paint. Without this, a
            reader who asked for larger text or high contrast sees one flash of
            the default rendering on every navigation. `beforeInteractive`
            runs before React hydrates; the class names match
            le-studio.css's opt-in accessibility blocks. */}
        {/* Theme before first paint: dark by default (the class above), light
            or "match device" if the reader chose it (lib/themePreference.ts). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var raw=localStorage.getItem("daily-debate:reader-preferences");if(!raw)return;var k=["large-text","dyslexia","high-contrast","reduce-motion"];var v=JSON.parse(raw);if(!Array.isArray(v))return;var h=document.documentElement;for(var i=0;i<k.length;i++){if(v.indexOf(k[i])!==-1)h.classList.add(k[i]);}}catch(e){}})();`,
          }}
        />
        {/* Site entity for search engines: the name and publisher every page
            belongs to. The /schools page carries its own FAQPage and
            SoftwareApplication; this is the WebSite + Organization pair. */}
        <script type="application/ld+json">{JSON.stringify(siteStructuredData())}</script>
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
