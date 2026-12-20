import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadDraft, saveDraft } from "@/lib/composerDraft";

function source(): string {
  return readFileSync(path.join(process.cwd(), "src/components/ArgumentRepair.tsx"), "utf8");
}

function memory() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

describe("ArgumentRepair tab-local draft", () => {
  it("uses the same debate and target-kind identity as repair history", () => {
    expect(source()).toContain(
      "const draftKey = debateId && target ? `repair:${debateId}:${target.kind}` : null;",
    );
  });

  it("restores after hydration before history and saves each edit", () => {
    const s = source();
    expect(s).toContain("const hydrated = useSyncExternalStore");
    expect(s).toContain('key={hydrated ? "restored" : "server"}');
    expect(s).toContain('canRestore && draftKey ? loadDraft(draftKey) : ""');
    expect(s).toContain("if (!canRestore || !debateId || !targetKind) return;");
    expect(s).toContain("if (draftKey) saveDraft(draftKey, next);");
  });

  it("clears the unsent copy only after the server accepts the repair", () => {
    const s = source();
    const accepted = s.indexOf('if (!res.ok) throw new Error(data.error || "Failed to record the repair.');
    const cleared = s.indexOf("if (draftKey) clearDraft(draftKey);");
    const completed = s.indexOf("onCompleted?.(data);");
    expect(accepted).toBeGreaterThan(-1);
    expect(cleared).toBeGreaterThan(accepted);
    expect(completed).toBeGreaterThan(cleared);
  });

  it("does not leak a draft into another debate or repair kind", () => {
    const storage = memory();
    saveDraft("repair:debate-one:evidence", "private words", 1000, storage);
    expect(loadDraft("repair:debate-two:evidence", 2000, storage)).toBe("");
    expect(loadDraft("repair:debate-one:logic", 2000, storage)).toBe("");
    expect(loadDraft("repair:debate-one:evidence", 2000, storage)).toBe("private words");
  });
});
