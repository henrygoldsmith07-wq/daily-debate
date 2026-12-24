import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
vi.mock("@/lib/backend/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }),
}));

import PrivacyPage, { metadata as privacyMetadata } from "./privacy/page";
import TermsPage, { metadata as termsMetadata } from "./terms/page";

describe("legal pages", () => {
  it("give a visitor a way back to the app from the privacy notice", async () => {
    const html = renderToStaticMarkup(await PrivacyPage());
    expect(html).toContain('href="/"');
    expect(html).toContain("← Daily Debate");
    expect(html).toContain('href="/schools"');
    expect(html).toContain("schools page");
  });

  it("give a visitor a way back to the app from the terms", () => {
    const html = renderToStaticMarkup(<TermsPage />);
    expect(html).toContain('href="/"');
    expect(html).toContain("← Daily Debate");
  });

  it("gives each legal page its own link preview", () => {
    expect(privacyMetadata.openGraph?.title).toBe("Privacy · Daily Debate");
    expect(privacyMetadata.openGraph?.url).toBe("/privacy");
    expect(termsMetadata.openGraph?.title).toBe("Terms · Daily Debate");
    expect(termsMetadata.openGraph?.url).toBe("/terms");
  });
});
