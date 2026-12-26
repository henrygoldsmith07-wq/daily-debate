import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import NotFound from "./not-found";
import ErrorPage from "./error";

describe("not-found and error screens", () => {
  it("gives a visitor on a stale link a way back and a way to the schools page", () => {
    const html = renderToStaticMarkup(<NotFound />);
    expect(html).toContain("We can&#x27;t find that page");
    expect(html).toContain("The link may be old or mistyped.");
    expect(html).toContain('href="/"');
    expect(html).toContain("Back to today&#x27;s debate");
    expect(html).toContain('href="/schools"');
    expect(html).toContain("For schools and clubs");
  });

  it("keeps the error screen copy neutral for signed-out visitors", () => {
    const html = renderToStaticMarkup(<ErrorPage error={new Error("boom")} reset={() => {}} />);
    expect(html).toContain("This page hit an unexpected error");
    expect(html).toContain("It&#x27;s not you. Try again, or come back in a moment.");
    expect(html).not.toContain("your saved debates and progress are safe");
  });
});
