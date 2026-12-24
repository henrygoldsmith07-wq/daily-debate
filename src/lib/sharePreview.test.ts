import { describe, expect, it } from "vitest";
import { SHARE_SITE_NAME, sharePreview } from "./sharePreview";

describe("share preview metadata", () => {
  it("gives a public page its own Open Graph title, description and path", () => {
    const preview = sharePreview("For schools and debate clubs · Daily Debate", "A four-minute starter.", "/schools");

    expect(preview.openGraph).toEqual({
      type: "website",
      siteName: SHARE_SITE_NAME,
      title: "For schools and debate clubs · Daily Debate",
      description: "A four-minute starter.",
      url: "/schools",
    });
  });

  it("mirrors the same title and description into the Twitter card", () => {
    const preview = sharePreview("Explore debates · Daily Debate", "Read both sides.", "/explore");

    expect(preview.twitter).toEqual({
      card: "summary",
      title: "Explore debates · Daily Debate",
      description: "Read both sides.",
    });
  });
});
