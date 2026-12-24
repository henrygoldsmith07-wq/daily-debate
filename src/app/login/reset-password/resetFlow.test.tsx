import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("token=test-token"),
}));

import { metadata as forgotMetadata } from "../forgot-password/page";
import { metadata as resetMetadata } from "./page";
import ResetPasswordForm from "./ResetPasswordForm";

describe("password reset pages", () => {
  it("give the forgot and reset screens their own titles and keep them out of search", () => {
    expect(forgotMetadata.title).toBe("Reset your password");
    expect(resetMetadata.title).toBe("Choose a new password");
    expect(forgotMetadata.robots).toEqual({ index: false, follow: false });
    expect(resetMetadata.robots).toEqual({ index: false, follow: false });
  });

  it("shows the 8-character minimum on the new-password field", () => {
    const html = renderToStaticMarkup(<ResetPasswordForm />);
    expect(html).toContain("At least 8 characters.");
    expect(html).toContain('aria-describedby="reset-password-hint"');
  });
});
