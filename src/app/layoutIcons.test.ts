import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const layout = readFileSync(path.join(process.cwd(), "src/app/layout.tsx"), "utf8");

describe("root layout icons", () => {
  it("points the apple-touch-icon at a PNG iOS can use, not the SVG logo", () => {
    expect(layout).toContain('url: "/icon-192.png"');
    expect(layout).toContain('type: "image/png"');
    expect(layout).not.toMatch(/apple:\s*"\/logo\.svg"/);
  });

  it("ships the PNG the layout points at", () => {
    expect(existsSync(path.join(process.cwd(), "public/icon-192.png"))).toBe(true);
  });
});
