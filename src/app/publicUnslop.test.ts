import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function source(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

// Unslop rule 2: an eyebrow above a title that already names the screen is
// filler. These public and guest screens carry their name in the title.
describe("public and guest screens carry no filler eyebrow", () => {
  const files = [
    "src/app/page.tsx",
    "src/components/GuestArena.tsx",
    "src/app/benchmark/page.tsx",
    "src/app/metrics/page.tsx",
    "src/app/rate/page.tsx",
  ];

  it.each(files)("%s renders no PageHeader eyebrow", (file) => {
    expect(source(file)).not.toContain("eyebrow=");
  });
});
