import { describe, expect, it } from "vitest";
import {
  filterPastMotions,
  parsePastMotionFilter,
  pastMotionCategories,
  shapePastMotions,
  type PastMotion,
  type PastMotionRow,
} from "./pastMotions";

const row = (topic_date: string, over: Partial<PastMotionRow> = {}): PastMotionRow => ({
  id: `t-${topic_date}`,
  topic_date,
  title: `Motion ${topic_date}`,
  category: null,
  debated: false,
  active_id: null,
  ...over,
});

describe("shapePastMotions", () => {
  it("keeps days before today inside the window, newest first", () => {
    const out = shapePastMotions(
      [row("2026-11-05"), row("2026-11-07"), row("2026-11-06", { debated: true }), row("2026-10-07"), row("2026-10-08"), row("1999-12-29")],
      "2026-11-07",
    );
    expect(out.map((m) => m.day)).toEqual(["2026-11-06", "2026-11-05", "2026-10-08"]);
    expect(out[0]).toMatchObject({ debated: true, activeDebateId: null });
  });

  it("drops malformed dates and duplicate days", () => {
    const out = shapePastMotions([row("nope"), row("2026-11-06"), row("2026-11-06", { id: "dup" })], "2026-11-07");
    expect(out.map((m) => m.id)).toEqual(["t-2026-11-06"]);
  });

  it("drops regex-shaped impossible days instead of rolling them into a real day", () => {
    // 2026-02-30 would parse as 2026-03-02 and land inside the window.
    const out = shapePastMotions([row("2026-02-30"), row("2026-03-01")], "2026-03-05");
    expect(out.map((m) => m.day)).toEqual(["2026-03-01"]);
  });

  it("returns nothing for an impossible today key", () => {
    expect(shapePastMotions([row("2026-03-01")], "2026-02-30")).toEqual([]);
    expect(shapePastMotions([row("2026-03-01")], "2026-13-01")).toEqual([]);
  });

  it("passes an unfinished debate through so it can be continued", () => {
    expect(shapePastMotions([row("2026-11-06", { active_id: "d1" })], "2026-11-07")[0].activeDebateId).toBe("d1");
  });

  it("returns nothing for a malformed today", () => {
    expect(shapePastMotions([row("2026-11-06")], "bad")).toEqual([]);
  });
});

const motion = (id: string, over: Partial<PastMotion> = {}): PastMotion => ({
  id,
  day: "2026-11-20",
  title: `Motion ${id}`,
  category: null,
  debated: false,
  activeDebateId: null,
  ...over,
});

const library = [
  motion("a", { title: "Should cities ban cars?", category: "Environment", debated: true }),
  motion("b", { title: "Is homework useful?", category: "Education", activeDebateId: "d1" }),
  motion("c", { title: "Should cars be taxed?" }),
];

describe("past motion filters", () => {
  it("matches a trimmed keyword in the title or category, case-insensitively", () => {
    expect(filterPastMotions(library, { query: "  CARS " }).map((m) => m.id)).toEqual(["a", "c"]);
    expect(filterPastMotions(library, { query: "education" }).map((m) => m.id)).toEqual(["b"]);
  });

  it("combines keyword and category with AND", () => {
    expect(filterPastMotions(library, { query: "cars", category: "Environment" }).map((m) => m.id)).toEqual(["a"]);
  });

  it("keeps the original order and learner state without mutating", () => {
    const out = filterPastMotions(library, { query: "cars" });
    expect(out.map((m) => m.id)).toEqual(["a", "c"]);
    expect(out[0]).toBe(library[0]);
    expect(out[0].debated).toBe(true);
    expect(out[1].activeDebateId).toBeNull();
    expect(library).toHaveLength(3);
  });

  it("returns every motion in order with no filters", () => {
    expect(filterPastMotions(library, { query: "  ", category: "" })).toEqual(library);
  });

  it("lists only distinct present categories in display order", () => {
    expect(pastMotionCategories([library[2], library[1], library[0], motion("d", { category: "Education" })])).toEqual([
      "Education",
      "Environment",
    ]);
  });

  it("parses URL parameters to a bounded first string value", () => {
    expect(parsePastMotionFilter({ q: "  cars ", category: ["Education", "Environment"] })).toEqual({
      query: "cars",
      category: "Education",
    });
    expect(parsePastMotionFilter({ q: "x".repeat(200), category: undefined })).toEqual({
      query: "x".repeat(80),
      category: "",
    });
  });
});
