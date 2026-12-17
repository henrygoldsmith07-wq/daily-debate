import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { emptyGraph } from "@/lib/argGraph";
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
