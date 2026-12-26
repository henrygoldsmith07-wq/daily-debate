import "server-only";

import { isDatabaseConfigured } from "./backend/env";
import { queryRows } from "./backend/sql";
import type { SchoolEnquiryInput } from "./schoolEnquiry";

// School and debate-club enquiries (migration 055). Stored only: nothing here
// sends email or calls an external service.

export interface SchoolEnquiryRow {
  id: string;
  name: string;
  role: string;
  organisation: string;
  email: string;
  group_size: string | null;
  message: string | null;
  created_at: string | Date;
}

/** Store one enquiry. Returns false when the database is not configured. */
export async function saveSchoolEnquiry(input: SchoolEnquiryInput): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  await queryRows(
    `INSERT INTO school_enquiries (name, role, organisation, email, group_size, message)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [input.name, input.role, input.organisation, input.email, input.groupSize, input.message],
  );
  return true;
}

/** Newest first for the admin analytics page. Null = unavailable, never zero. */
export async function loadSchoolEnquiries(limit = 50): Promise<SchoolEnquiryRow[] | null> {
  if (!isDatabaseConfigured()) return null;
  try {
    return await queryRows<SchoolEnquiryRow>(
      `SELECT id, name, role, organisation, email, group_size, message, created_at
       FROM school_enquiries
       ORDER BY created_at DESC
       LIMIT $1`,
      [limit],
    );
  } catch (error) {
    console.error("school enquiries read failed:", error);
    return null;
  }
}
