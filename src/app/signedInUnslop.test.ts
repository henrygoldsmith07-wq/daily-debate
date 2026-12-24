import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function source(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

// Unslop rule 2: an eyebrow above a page title that already names the page is
// filler. These signed-in screens carry their name in the title, so they
// render no eyebrow.
describe("signed-in screens carry no filler eyebrow", () => {
  const pages = [
    "src/app/history/page.tsx",
    "src/app/leaderboard/page.tsx",
    "src/app/motions/page.tsx",
    "src/app/political-identifier/page.tsx",
    "src/components/PoliticalIdentifierView.tsx",
    "src/app/progress/page.tsx",
    "src/components/ArgumentDnaView.tsx",
  ];

  it.each(pages)("%s renders no PageHeader eyebrow", (file) => {
    expect(source(file)).not.toContain("eyebrow=");
  });

  it("history does not badge the counts the list already shows", () => {
    const s = source("src/app/history/page.tsx");
    expect(s).not.toContain("solo shown");
    expect(s).not.toContain("PvP shown");
  });

  it("leaderboard shows the signed-in rank only when the player is outside the table", () => {
    const s = source("src/app/leaderboard/page.tsx");
    expect(s).not.toContain("Points position");
    expect(s).toContain("yourRank !== null && !inTable");
  });
});
