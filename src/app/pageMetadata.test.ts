import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

// A page with no metadata inherits the home title ("Daily Debate — a 4-minute
// daily debate practice") in the browser tab, so the tab never names the page
// the reader is on. Every page except the home page sets its own title.
describe("page metadata", () => {
  it("gives every page its own title instead of inheriting the home title", () => {
    const root = path.join(process.cwd(), "src/app");
    const pages = walk(root).filter((file) => file.endsWith("page.tsx"));
    expect(pages.length).toBeGreaterThan(10);
    for (const file of pages) {
      const rel = path.relative(root, file).replace(/\\/g, "/");
      if (rel === "page.tsx") continue;
      const source = readFileSync(file, "utf8");
      expect(
        /export (const metadata|async function generateMetadata|function generateMetadata)/.test(source),
        rel,
      ).toBe(true);
    }
  });
});
