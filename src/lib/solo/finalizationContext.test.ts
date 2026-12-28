import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/repairEffectiveness", () => ({
  countWeaknessesForSide: (graph: { n: number }) => ({ circular: graph.n }),
}));

import { buildPriorDebateKinds, loadSoloFinalizationContext } from "./finalizationContext";
import type { BackendClient } from "@/lib/backend/client";
import type { ObservableAssessment } from "@/lib/observableAssessment";

const assessment = (n: number) => ({ graph: { n } }) as unknown as ObservableAssessment;

describe("buildPriorDebateKinds", () => {
  it("returns oldest-first using the stored completion times", () => {
    const merged = new Map([["new", assessment(2)], ["old", assessment(1)]]);
    const out = buildPriorDebateKinds(
      [
        { id: "new", completed_at: "2026-10-20T10:00:00Z" },
        { id: "old", completed_at: "2026-10-10T10:00:00Z" },
      ],
      merged,
    );
    expect(out).toEqual([
      { completedAt: "2026-10-10T10:00:00Z", kinds: { circular: 1 } },
      { completedAt: "2026-10-20T10:00:00Z", kinds: { circular: 2 } },
    ]);
  });

  it("drops debates with missing or unparseable completion times instead of stamping now", () => {
    const merged = new Map([["a", assessment(1)], ["b", assessment(2)], ["c", assessment(3)]]);
    const out = buildPriorDebateKinds(
      [
        { id: "a", completed_at: null },
        { id: "b", completed_at: "garbage" },
        { id: "c", completed_at: "2026-10-01T00:00:00Z" },
      ],
      merged,
    );
    expect(out).toEqual([{ completedAt: "2026-10-01T00:00:00Z", kinds: { circular: 3 } }]);
  });

  it("skips debates with no merged assessment", () => {
    expect(buildPriorDebateKinds([{ id: "x", completed_at: "2026-10-01T00:00:00Z" }], new Map())).toEqual([]);
  });
});

describe("loadSoloFinalizationContext", () => {
  it("starts the topic and prior-debate reads together instead of one after the other", async () => {
    const started: string[] = [];
    const resolvers: Array<() => void> = [];
    const rows: Record<string, unknown> = {
      daily_topics: { title: "Motion", category: "Education" },
      solo_debates: [],
    };
    const db = {
      from(table: string) {
        started.push(table);
        const builder = {
          select: () => builder,
          eq: () => builder,
          neq: () => builder,
          order: () => builder,
          limit: () => builder,
          in: () => builder,
          not: () => builder,
          single: () => builder,
          then: (resolve: (value: unknown) => void) => {
            resolvers.push(() => resolve({ data: rows[table] ?? null, error: null }));
          },
        };
        return builder;
      },
    };
    const pending = loadSoloFinalizationContext({
      db: db as unknown as BackendClient,
      userId: "u1",
      debateId: "d1",
      topicId: "t1",
    });
    // Both reads are in flight before either has resolved: a sequential loader
    // would only have started the topic read at this point.
    expect(started).toEqual(["daily_topics", "solo_debates"]);
    for (let i = 0; i < 10 && resolvers.length < 2; i++) await Promise.resolve();
    expect(resolvers.length).toBe(2);
    while (resolvers.length) resolvers.shift()!();
    const result = await pending;
    expect(result).toEqual({
      ok: true,
      topic: { title: "Motion", category: "Education" },
      priorAssessments: [],
      priorDebateKinds: [],
    });
  });
});
