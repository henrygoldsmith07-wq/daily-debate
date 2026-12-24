import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

// The root layout's title template appends " · Daily Debate" to every page
// title. A page that already names the app renders "… · Daily Debate · Daily
// Debate" in the tab, so only an absolute title may carry the app name.
describe("page titles", () => {
  it("never repeat the Daily Debate suffix that the layout template adds", () => {
    const pages = walk(path.join(process.cwd(), "src/app")).filter((file) => file.endsWith("page.tsx"));
    expect(pages.length).toBeGreaterThan(10);
    for (const file of pages) {
      const source = readFileSync(file, "utf8");
      const titles = [...source.matchAll(/title:\s*(?:"([^"]*)"|`([^`]*)`)/g)].map((match) => match[1] ?? match[2] ?? "");
      for (const title of titles) {
        expect(title, file).not.toContain("Daily Debate");
      }
    }
  });
});
