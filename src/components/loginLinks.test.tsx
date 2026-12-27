import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import AcceptChallengeButton from "./AcceptChallengeButton";
import ExploreVote from "./ExploreVote";

describe("signed-out login links carry the return context", () => {
  it("sends a visitor who wants to accept a challenge back to the challenge with the reason", () => {
    const html = renderToStaticMarkup(<AcceptChallengeButton code="abc234" signedIn={false} />);
    expect(html).toContain('href="/login?reason=sign-in-required&amp;next=%2Fchallenge%2Fabc234"');
  });

  it("sends a visitor who wants to vote in Explore back to the debate with the reason", () => {
    const html = renderToStaticMarkup(
      <ExploreVote
        kind="solo"
        id="d1"
        forName="For"
        againstName="Against"
        initialVotes={null}
        initialMyVote={null}
        isParticipant={false}
        signedIn={false}
      />,
    );
    expect(html).toContain('href="/login?reason=sign-in-required&amp;next=%2Fexplore%2Fsolo%2Fd1"');
  });
});
