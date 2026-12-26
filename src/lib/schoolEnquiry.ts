// School and debate-club enquiries (migration 055).
//
// Pure validation shared by the /schools form (client) and the POST route
// (server): one set of rules, one set of messages. The server never trusts the
// client's copy — it parses the raw JSON body with the same function.

export const SCHOOL_ENQUIRY_ROLES = [
  { value: "teacher", label: "Teacher" },
  { value: "coach", label: "Debate coach" },
  { value: "club-organiser", label: "Club organiser" },
  { value: "student", label: "Student" },
  { value: "other", label: "Other" },
] as const;

export type SchoolEnquiryRole = (typeof SCHOOL_ENQUIRY_ROLES)[number]["value"];

export const SCHOOL_ENQUIRY_LIMITS = {
  name: 120,
  organisation: 160,
  email: 254,
  groupSize: 60,
  message: 2000,
} as const;

export type SchoolEnquiryField = "name" | "role" | "organisation" | "email" | "groupSize" | "message";

export interface SchoolEnquiryInput {
  name: string;
  role: SchoolEnquiryRole;
  organisation: string;
  email: string;
  groupSize: string | null;
  message: string | null;
}

export type SchoolEnquiryParseResult =
  | { ok: true; value: SchoolEnquiryInput }
  | { ok: false; field: SchoolEnquiryField; error: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function trimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isRole(value: string): value is SchoolEnquiryRole {
  return SCHOOL_ENQUIRY_ROLES.some((role) => role.value === value);
}

export function parseSchoolEnquiry(input: unknown): SchoolEnquiryParseResult {
  if (!input || typeof input !== "object") {
    return { ok: false, field: "name", error: "Enter your name." };
  }
  const body = input as Record<string, unknown>;

  const name = trimmed(body.name);
  if (!name) return { ok: false, field: "name", error: "Enter your name." };
  if (name.length > SCHOOL_ENQUIRY_LIMITS.name) {
    return { ok: false, field: "name", error: `Keep your name under ${SCHOOL_ENQUIRY_LIMITS.name} characters.` };
  }

  const role = trimmed(body.role);
  if (!isRole(role)) return { ok: false, field: "role", error: "Choose your role." };

  const organisation = trimmed(body.organisation);
  if (!organisation) return { ok: false, field: "organisation", error: "Enter your school or club." };
  if (organisation.length > SCHOOL_ENQUIRY_LIMITS.organisation) {
    return {
      ok: false,
      field: "organisation",
      error: `Keep the school or club name under ${SCHOOL_ENQUIRY_LIMITS.organisation} characters.`,
    };
  }

  const email = trimmed(body.email);
  if (!email || email.length > SCHOOL_ENQUIRY_LIMITS.email || !EMAIL_PATTERN.test(email)) {
    return { ok: false, field: "email", error: "Enter a valid email address." };
  }

  const groupSize = trimmed(body.groupSize);
  if (groupSize.length > SCHOOL_ENQUIRY_LIMITS.groupSize) {
    return {
      ok: false,
      field: "groupSize",
      error: `Keep the group size under ${SCHOOL_ENQUIRY_LIMITS.groupSize} characters.`,
    };
  }

  const message = trimmed(body.message);
  if (message.length > SCHOOL_ENQUIRY_LIMITS.message) {
    return {
      ok: false,
      field: "message",
      error: `Keep the message under ${SCHOOL_ENQUIRY_LIMITS.message.toLocaleString("en-GB")} characters.`,
    };
  }

  return {
    ok: true,
    value: {
      name,
      role,
      organisation,
      email,
      groupSize: groupSize || null,
      message: message || null,
    },
  };
}

export function schoolEnquiryRoleLabel(role: string): string {
  return SCHOOL_ENQUIRY_ROLES.find((item) => item.value === role)?.label ?? role;
}
