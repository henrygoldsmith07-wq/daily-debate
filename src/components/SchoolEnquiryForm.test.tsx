import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import SchoolEnquiryForm, { SchoolEnquirySent } from "./SchoolEnquiryForm";

describe("school enquiry form", () => {
  it("renders the labelled fields and the send button", () => {
    const html = renderToStaticMarkup(<SchoolEnquiryForm />);
    expect(html).toContain('data-testid="school-enquiry-form"');
    expect(html).toContain('name="name"');
    expect(html).toContain('name="role"');
    expect(html).toContain('name="organisation"');
    expect(html).toContain('name="email"');
    expect(html).toContain('name="groupSize"');
    expect(html).toContain('name="message"');
    expect(html).toContain("Send enquiry");
    expect(html).toContain('href="/privacy"');
  });

  it("gives a teacher who just enquired the next step: try today's motion", () => {
    const html = renderToStaticMarkup(<SchoolEnquirySent name="Sam" email="sam@school.example" />);
    expect(html).toContain('data-testid="school-enquiry-sent"');
    expect(html).toContain("Thanks, Sam.");
    expect(html).toContain("sam@school.example");
    expect(html).toContain("Nothing else was sent");
    expect(html).toContain("try today&#x27;s motion");
    expect(html).toContain('href="/"');
    expect(html).toContain("no account needed");
  });
});
