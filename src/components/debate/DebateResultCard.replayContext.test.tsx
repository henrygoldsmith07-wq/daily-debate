import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { emptyGraph } from "@/lib/argGraph";
import type { RepairTarget } from "@/lib/argumentRepair";
import { DebateResultCard } from "./DebateResultCard";
import type { ReplayView } from "./types";

const view: ReplayView = {
  totalScore: 10,
  performanceScore: 50,
  snapshot: null,
  argGraph: emptyGraph(),
  repaired: false,
  summary: { overallFeedback: "Feedback.", strengths: [], improvements: [] },
  fresh: false,
};

function render(topicTitle?: string, topicPrompt?: string) {
  return renderToStaticMarkup(
    <DebateResultCard
      view={view}
      format="sprint"
      debateId="d1"
      side="for"
      repairRetest={null}
      retestOutcome={null}
      completedRepaired={false}
      freshResult={null}
      repairRef={{ current: null }}
      onRepairSucceeded={() => undefined}
      topicTitle={topicTitle}
      topicPrompt={topicPrompt}
    />,
  );
}

describe("DebateResultCard replay context", () => {
  it("shows the motion a returned learner is reviewing", () => {
    const html = render("Cap city bus fares", "Should the city cap bus fares at two pounds?");
    expect(html).toContain('data-testid="replay-motion"');
    expect(html).toContain("Cap city bus fares");
    expect(html).toContain("Should the city cap bus fares at two pounds?");
  });

  it("adds no empty context block when the motion is unavailable", () => {
    expect(render()).not.toContain('data-testid="replay-motion"');
  });
});

describe("DebateResultCard quoted evidence", () => {
  // The learner's and opponent's moves are quoted material on every surface;
  // the result card is where a learner returns to read them.
  const sourceText = "Everyone knows nuclear is dangerous, so we should ban it.";
  const viewWithWeakness: ReplayView = {
    ...view,
    snapshot: {
      highlight: null,
      weakness: {
        headline: "Claims without support",
        whyItMatters: "Unsupported claims are easy to dismiss.",
        repair: {
          kind: "unsupported_claim",
          title: "T",
          prompt: "P",
          sourceText,
          practiceOnly: false,
          sourceRound: 2,
        } as unknown as RepairTarget,
        kind: "unsupported_claim",
      },
      uncertainty: [],
    } as unknown as ReplayView["snapshot"],
  };

  function renderWith(
    overrides: Partial<Parameters<typeof DebateResultCard>[0]> = {},
    cardView: ReplayView = viewWithWeakness,
  ) {
    return renderToStaticMarkup(
      <DebateResultCard
        view={cardView}
        format="sprint"
        debateId="d1"
        side="for"
        repairRetest={null}
        retestOutcome={null}
        completedRepaired={false}
        freshResult={null}
        repairRef={{ current: null }}
        onRepairSucceeded={() => undefined}
        {...overrides}
      />,
    );
  }

  it("quotes the weakness evidence in the house serif", () => {
    const html = renderWith();
    expect(html).toContain('data-testid="weakness-evidence"');
    expect(html).toContain('class="room-quote mt-0.5"');
    expect(html).toContain(sourceText);
  });

  it("quotes the retest before/after in the house serif, not italic sans", () => {
    const before = "Everyone knows nuclear is dangerous.";
    const after = "Nuclear caused X deaths per TWh against coal (Lazard, 2026).";
    const html = renderWith({
      repairRetest: { assigned: true } as unknown as Parameters<typeof DebateResultCard>[0]["repairRetest"],
      retestOutcome: {
        outcome: "skill-not-observed",
        label: "L",
        detail: "The move did not show up.",
        skillLabel: "Evidence",
        comparison: { before, after, reusedPhrases: ["dangerous"] },
      } as unknown as Parameters<typeof DebateResultCard>[0]["retestOutcome"],
    });
    expect(html).toContain('data-testid="repair-retest-comparison"');
    expect(html).not.toContain('class="italic"');
    // Before, after and the reused phrase are all the learner's own words.
    expect(html.match(/class="room-quote"/g)?.length).toBe(3);
    expect(html).toContain(before);
    expect(html).toContain(after);
  });
});
