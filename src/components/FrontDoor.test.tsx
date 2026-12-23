import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import FrontDoor from "./FrontDoor";

// The shared front-door shell is what makes sign-in, forgot and reset look like
// one product. It must carry the labelled proof and legal links, and leave the
// screen's own child as the only action in the right column.

describe("FrontDoor shell", () => {
  const html = renderToStaticMarkup(
    <FrontDoor>
      <button type="button">Do the one job</button>
    </FrontDoor>,
  );

  it("shows the labelled repair proof", () => {
    expect(html).toContain("login-door");
    expect(html).toContain("One repair, in the margin");
    expect(html).toContain("Sample · not your work");
    expect(html).toContain("<mark>because a 32-hour schedule held output steady while sick days fell in the Iceland trials</mark>");
  });

  it("keeps the child as the primary action and the legal routes", () => {
    expect(html).toContain("login-auth");
    expect(html).toContain("Do the one job</button>");
    expect(html).toContain("Privacy");
    expect(html).toContain("Terms");
  });

  it("has a single h1, the product wordmark", () => {
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain("<h1 class=\"login-wordmark\">Daily Debate</h1>");
  });

  it("keeps the sign-in caption by default and lets a screen name its own", () => {
    expect(html).toContain("That is the whole job. Sign in to keep your own repairs.");

    const signup = renderToStaticMarkup(
      <FrontDoor caption="That is the whole job. Sign in or create a free account to keep your own repairs.">
        <button type="button">Do the one job</button>
      </FrontDoor>,
    );
    expect(signup).toContain("Sign in or create a free account to keep your own repairs.");
    expect(signup).not.toContain("That is the whole job. Sign in to keep your own repairs.");
  });
});
