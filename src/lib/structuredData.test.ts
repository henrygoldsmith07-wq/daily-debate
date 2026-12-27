import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { HOME_DESCRIPTION } from "./homeMetadata";
import { siteStructuredData } from "./structuredData";

describe("siteStructuredData", () => {
  const origin = "https://daily-debate.test";
  const data = siteStructuredData(origin);

  it("names the site and its publisher with the origin it was given", () => {
    expect(data).toHaveLength(2);
    const [website, org] = data;
    expect(website["@type"]).toBe("WebSite");
    expect(website.name).toBe("Daily Debate");
    expect(website.url).toBe("https://daily-debate.test/");
    expect(website.description).toBe(HOME_DESCRIPTION);
    expect(website.inLanguage).toBe("en-GB");
    expect(website.publisher).toEqual({
      "@type": "Organization",
      name: "Daily Debate",
      url: "https://daily-debate.test/",
    });
    expect(org["@type"]).toBe("Organization");
    expect(org.name).toBe("Daily Debate");
    expect(org.url).toBe("https://daily-debate.test/");
    expect(org.logo).toBe("https://daily-debate.test/icon-512.png");
  });

  it("serialises to JSON with no undefined fields", () => {
    const json = JSON.stringify(data);
    expect(json).not.toContain("undefined");
    expect(JSON.parse(json)).toEqual(data);
  });

  it("is rendered by the root layout", () => {
    const layout = readFileSync(path.join(process.cwd(), "src/app/layout.tsx"), "utf8");
    expect(layout).toContain('type="application/ld+json"');
    expect(layout).toContain("JSON.stringify(siteStructuredData())");
  });
});
