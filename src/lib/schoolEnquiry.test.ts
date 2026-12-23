import { describe, expect, it } from "vitest";
import { parseSchoolEnquiry, schoolEnquiryRoleLabel, SCHOOL_ENQUIRY_LIMITS } from "./schoolEnquiry";

const valid = {
  name: "  Alex Morgan ",
  role: "teacher",
  organisation: "Cardiff High School",
  email: " alex@example.org ",
  groupSize: " 30 students ",
  message: " We would like to use it with a Year 10 class. ",
};

describe("parseSchoolEnquiry", () => {
  it("accepts a complete enquiry and trims every field", () => {
    expect(parseSchoolEnquiry(valid)).toEqual({
      ok: true,
      value: {
        name: "Alex Morgan",
        role: "teacher",
        organisation: "Cardiff High School",
        email: "alex@example.org",
        groupSize: "30 students",
        message: "We would like to use it with a Year 10 class.",
      },
    });
  });

  it("treats the optional fields as null when left blank", () => {
    const result = parseSchoolEnquiry({ ...valid, groupSize: "  ", message: "" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.groupSize).toBeNull();
      expect(result.value.message).toBeNull();
    }
  });

  const badCases: Array<[string, Record<string, unknown>, string]> = [
    ["name", { ...valid, name: "   " }, "Enter your name."],
    ["role", { ...valid, role: "headteacher" }, "Choose your role."],
    ["organisation", { ...valid, organisation: "" }, "Enter your school or club."],
    ["email", { ...valid, email: "not-an-email" }, "Enter a valid email address."],
    ["email", { ...valid, email: "a@b" }, "Enter a valid email address."],
  ];
  it.each(badCases)("rejects a bad %s", (field, input, error) => {
    expect(parseSchoolEnquiry(input)).toEqual({ ok: false, field, error });
  });

  it("rejects an overlong message, name and group size", () => {
    const longMessage = parseSchoolEnquiry({ ...valid, message: "x".repeat(SCHOOL_ENQUIRY_LIMITS.message + 1) });
    expect(longMessage.ok).toBe(false);
    if (!longMessage.ok) expect(longMessage.field).toBe("message");

    const longName = parseSchoolEnquiry({ ...valid, name: "x".repeat(SCHOOL_ENQUIRY_LIMITS.name + 1) });
    expect(longName.ok).toBe(false);
    if (!longName.ok) expect(longName.field).toBe("name");

    const longGroup = parseSchoolEnquiry({ ...valid, groupSize: "x".repeat(SCHOOL_ENQUIRY_LIMITS.groupSize + 1) });
    expect(longGroup.ok).toBe(false);
    if (!longGroup.ok) expect(longGroup.field).toBe("groupSize");
  });

  it("rejects a non-object body", () => {
    expect(parseSchoolEnquiry(null)).toEqual({ ok: false, field: "name", error: "Enter your name." });
  });

  it("labels every role", () => {
    expect(schoolEnquiryRoleLabel("teacher")).toBe("Teacher");
    expect(schoolEnquiryRoleLabel("coach")).toBe("Debate coach");
    expect(schoolEnquiryRoleLabel("club-organiser")).toBe("Club organiser");
  });
});
