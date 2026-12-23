import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rateLimit";
import { isDatabaseConfigured } from "@/lib/backend/env";
import { parseSchoolEnquiry } from "@/lib/schoolEnquiry";
import { saveSchoolEnquiry } from "@/lib/schoolEnquiryServer";

const UNAVAILABLE = "The enquiry form is temporarily unavailable. Please try again later.";

// School and debate-club enquiries (migration 055). Open to signed-out
// visitors: a teacher should not need an account to ask about using Daily
// Debate with a class. Rate-limited per IP, validated with the same parser the
// form uses, and stored only — nothing is sent anywhere.
export async function POST(request: Request) {
  const limited = await checkRateLimit(request, { name: "school-enquiry", limit: 5, windowMs: 10 * 60_000 });
  if (limited) return limited;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  // Honeypot: the form carries a hidden "website" field a person never fills.
  // Answer as if accepted and store nothing, so a bot gets no signal.
  if (body && typeof body.website === "string" && body.website.trim() !== "") {
    return NextResponse.json({ ok: true });
  }

  const parsed = parseSchoolEnquiry(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error, field: parsed.field }, { status: 400 });
  if (!isDatabaseConfigured()) return NextResponse.json({ error: UNAVAILABLE }, { status: 503 });

  try {
    const saved = await saveSchoolEnquiry(parsed.value);
    if (!saved) return NextResponse.json({ error: UNAVAILABLE }, { status: 503 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("school enquiry save failed:", error);
    return NextResponse.json({ error: "Your enquiry could not be saved. Please try again." }, { status: 503 });
  }
}
