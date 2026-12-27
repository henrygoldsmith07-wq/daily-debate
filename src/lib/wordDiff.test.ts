import { describe, expect, it } from "vitest";
import { changedWordsInRewrite } from "./wordDiff";

// The accepted-rewrite mark-up must be deterministic and honest: only words
// that genuinely are not part of the original's alignment get marked.

describe("changedWordsInRewrite", () => {
  it("marks nothing when the rewrite equals the original", () => {
    const segments = changedWordsInRewrite(
      "Schools should start later.",
      "Schools should start later.",
    );
    expect(segments).toEqual([{ text: "Schools should start later.", changed: false }]);
  });

  it("marks only the inserted reason", () => {
    const segments = changedWordsInRewrite(
      "Schools should start later.",
      "Schools should start later because sleep improves concentration.",
    );
    const marked = segments.filter((s) => s.changed).map((s) => s.text.trim());
    expect(marked).toEqual(["because sleep improves concentration."]);
    expect(segments[0].text).toBe("Schools should start later ");
    expect(segments[0].changed).toBe(false);
  });

  it("marks a word that moved across others, together with the new tail", () => {
    // A sequence diff cannot keep a word that jumped position: "later" moved
    // past three words, so it reads as changed alongside the added phrase.
    const segments = changedWordsInRewrite(
      "Later starts help students.",
      "Starts help students later, a lot.",
    );
    const marked = segments.filter((s) => s.changed).map((s) => s.text.trim());
    expect(marked).toEqual(["later, a lot."]);
    expect(segments[0].text).toBe("Starts help students ");
    expect(segments[0].changed).toBe(false);
  });

  it("marks everything when the original is empty", () => {
    const segments = changedWordsInRewrite("", "A fresh rewrite.");
    expect(segments).toEqual([{ text: "A fresh rewrite.", changed: true }]);
  });

  it("returns no segments for an empty rewrite", () => {
    expect(changedWordsInRewrite("Some original.", "")).toEqual([]);
  });

  it("keeps a long shared sequence intact (typed-array width)", () => {
    const shared = Array.from({ length: 300 }, (_, i) => `w${i}`);
    const original = shared.join(" ");
    const rewrite = `${shared.slice(0, 150).join(" ")} extra ${shared.slice(150).join(" ")}`;
    const marked = changedWordsInRewrite(original, rewrite)
      .filter((s) => s.changed)
      .map((s) => s.text.trim());
    expect(marked).toEqual(["extra"]);
  });

  it("preserves internal whitespace exactly", () => {
    const segments = changedWordsInRewrite("One two.", "One  two.");
    expect(segments.map((s) => s.text).join("")).toBe("One  two.");
  });
});
