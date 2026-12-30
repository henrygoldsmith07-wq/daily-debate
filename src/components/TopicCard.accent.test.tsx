import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

import TopicCard from "./TopicCard";
import { dailyNumber } from "@/lib/shareCard";
import type { DailyTopic } from "@/lib/types";

// The signed-in motion card carries no rotating daily accent hue, matching
// the guest card (GuestArena.test). One accent job across both cards:
// --speak means the learner's action/progress, never a different hue a day.
describe("TopicCard accent discipline", () => {
  it("renders no daily-accent class or --motion-accent variable", () => {
    const topic = {
      id: "topic-1",
      title: "Cities should ban cars from their centres",
      prompt: "Should they?",
      category: "Policy",
      topic_date: "2026-12-11",
      sources: [],
    } as unknown as DailyTopic;
    const html = renderToStaticMarkup(<TopicCard topic={topic} activeDebateId={null} />);
    expect(html).not.toContain("has-daily-accent");
    expect(html).not.toContain("--motion-accent");
    expect(html).toContain("home-motion-card");
  });

  it("stamps the card with the day's number as its one big numeral", () => {
    const topic = {
      id: "topic-1",
      title: "Cities should ban cars from their centres",
      prompt: "Should they?",
      category: "Policy",
      topic_date: "2026-12-11",
      sources: [],
    } as unknown as DailyTopic;
    const html = renderToStaticMarkup(<TopicCard topic={topic} activeDebateId={null} />);
    expect(html).toContain('data-testid="home-motion-daynum"');
    expect(html).toContain(`No. ${dailyNumber(topic.topic_date)}`);
  });
});
