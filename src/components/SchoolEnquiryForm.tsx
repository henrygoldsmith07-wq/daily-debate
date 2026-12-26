"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  parseSchoolEnquiry,
  SCHOOL_ENQUIRY_LIMITS,
  SCHOOL_ENQUIRY_ROLES,
  type SchoolEnquiryField,
} from "@/lib/schoolEnquiry";

type Status = "idle" | "sending" | "sent" | "error";

const FIELD_ORDER: SchoolEnquiryField[] = ["name", "role", "organisation", "email", "groupSize", "message"];

/**
 * The confirmation a teacher sees after sending an enquiry. It repeats who
 * will be replied to, says nothing else was sent, and gives the warmest lead
 * the next step: trying today's motion while they wait for a reply.
 */
export function SchoolEnquirySent({ name, email }: { name: string; email: string }) {
  return (
    <div className="surface-card schools-form-card p-5 sm:p-6" role="status" data-testid="school-enquiry-sent">
      <h3 className="text-base font-semibold">Thanks, {name}.</h3>
      <p className="mt-2 text-sm leading-6 text-ink2">
        Your enquiry is saved. We will reply to <strong>{email}</strong>.
      </p>
      <p className="mt-2 text-xs leading-5 text-ink3">
        Nothing else was sent, and we do not use your details for marketing.
      </p>
      <p className="mt-3 text-sm leading-6 text-ink2">
        While you wait,{" "}
        <Link href="/" className="underline underline-offset-2 hover:text-ink2">
          try today&apos;s motion
        </Link>{" "}
        — no account needed.
      </p>
    </div>
  );
}

/**
 * School and club enquiry form (migration 055). Validated with the same pure
 * parser the API route uses, so the message a visitor sees is the message the
 * server would give. Typed values stay in the form after an error; a failed
 * submit moves focus to the field to fix (or the error summary for a network
 * failure). The hidden "website" field is a honeypot a person never fills.
 */
export default function SchoolEnquiryForm() {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [errorField, setErrorField] = useState<SchoolEnquiryField | null>(null);
  const [sent, setSent] = useState<{ name: string; email: string } | null>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  function focusProblem(field: SchoolEnquiryField | null) {
    requestAnimationFrame(() => {
      const control = field && formRef.current ? formRef.current.querySelector<HTMLElement>(`[name="${field}"]`) : null;
      if (control) control.focus();
      else summaryRef.current?.focus();
    });
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;
    const data = new FormData(event.currentTarget);
    const payload = {
      name: String(data.get("name") ?? ""),
      role: String(data.get("role") ?? ""),
      organisation: String(data.get("organisation") ?? ""),
      email: String(data.get("email") ?? ""),
      groupSize: String(data.get("groupSize") ?? ""),
      message: String(data.get("message") ?? ""),
      website: String(data.get("website") ?? ""),
    };
    const parsed = parseSchoolEnquiry(payload);
    if (!parsed.ok) {
      setError(parsed.error);
      setErrorField(parsed.field);
      setStatus("error");
      focusProblem(parsed.field);
      return;
    }
    setStatus("sending");
    setError(null);
    setErrorField(null);
    try {
      const res = await fetch("/api/schools/enquiry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => null)) as { error?: unknown; field?: unknown } | null;
      if (!res.ok) {
        const field =
          typeof json?.field === "string" && (FIELD_ORDER as string[]).includes(json.field)
            ? (json.field as SchoolEnquiryField)
            : null;
        setError(typeof json?.error === "string" ? json.error : "Your enquiry could not be sent. Please try again.");
        setErrorField(field);
        setStatus("error");
        focusProblem(field);
        return;
      }
      setSent({ name: parsed.value.name, email: parsed.value.email });
      setStatus("sent");
    } catch {
      setError("Your enquiry could not be sent. Check your connection and try again.");
      setErrorField(null);
      setStatus("error");
      focusProblem(null);
    }
  }

  if (status === "sent" && sent) {
    return <SchoolEnquirySent name={sent.name} email={sent.email} />;
  }

  const sending = status === "sending";
  const errorId = error ? "school-enquiry-error" : undefined;

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      noValidate
      className="surface-card schools-form-card p-5 sm:p-6"
      data-testid="school-enquiry-form"
    >
      <div ref={summaryRef} tabIndex={-1} aria-live="polite">
        {error ? (
          <p id="school-enquiry-error" className="schools-form-error" role="alert" data-testid="school-enquiry-error">
            {error}
          </p>
        ) : null}
      </div>
      <div className="schools-form-grid">
        <label className="schools-field">
          <span>
            Your name <span className="schools-required">required</span>
          </span>
          <input
            name="name"
            type="text"
            autoComplete="name"
            maxLength={SCHOOL_ENQUIRY_LIMITS.name}
            required
            aria-invalid={errorField === "name" || undefined}
            aria-describedby={errorField === "name" ? errorId : undefined}
            className="field"
          />
        </label>
        <label className="schools-field">
          <span>
            Role <span className="schools-required">required</span>
          </span>
          <select
            name="role"
            defaultValue=""
            required
            aria-invalid={errorField === "role" || undefined}
            aria-describedby={errorField === "role" ? errorId : undefined}
            className="field"
          >
            <option value="" disabled>
              Choose one
            </option>
            {SCHOOL_ENQUIRY_ROLES.map((role) => (
              <option key={role.value} value={role.value}>
                {role.label}
              </option>
            ))}
          </select>
        </label>
        <label className="schools-field">
          <span>
            School or club <span className="schools-required">required</span>
          </span>
          <input
            name="organisation"
            type="text"
            autoComplete="organization"
            maxLength={SCHOOL_ENQUIRY_LIMITS.organisation}
            required
            aria-invalid={errorField === "organisation" || undefined}
            aria-describedby={errorField === "organisation" ? errorId : undefined}
            className="field"
          />
        </label>
        <label className="schools-field">
          <span>
            Email <span className="schools-required">required</span>
          </span>
          <input
            name="email"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="email"
            maxLength={SCHOOL_ENQUIRY_LIMITS.email}
            required
            aria-invalid={errorField === "email" || undefined}
            aria-describedby={errorField === "email" ? errorId : undefined}
            className="field"
          />
        </label>
        <label className="schools-field">
          <span>
            Group size <span className="schools-optional">optional</span>
          </span>
          <input
            name="groupSize"
            type="text"
            autoComplete="off"
            maxLength={SCHOOL_ENQUIRY_LIMITS.groupSize}
            placeholder="e.g. 30 students"
            aria-invalid={errorField === "groupSize" || undefined}
            aria-describedby={errorField === "groupSize" ? errorId : undefined}
            className="field"
          />
        </label>
        <label htmlFor="school-enquiry-message" className="schools-field schools-field-wide">
          <span>
            What would you like to use it for? <span className="schools-optional">optional</span>
          </span>
          <textarea
            id="school-enquiry-message"
            name="message"
            rows={4}
            maxLength={SCHOOL_ENQUIRY_LIMITS.message}
            aria-invalid={errorField === "message" || undefined}
            aria-describedby={errorField === "message" ? errorId : undefined}
            className="field resize-none"
          />
        </label>
      </div>
      <div className="schools-honeypot" aria-hidden="true">
        <label>
          Website
          <input name="website" type="text" tabIndex={-1} autoComplete="off" maxLength={200} />
        </label>
      </div>
      <div className="schools-form-actions">
        <button type="submit" className="btn btn-primary px-4 py-3 text-sm" disabled={sending} data-testid="school-enquiry-submit">
          {sending ? "Sending…" : "Send enquiry"}
        </button>
        <p className="text-xs leading-5 text-ink3">
          We store what you enter here to reply to your enquiry. We do not use it for marketing. See the{" "}
          <a href="/privacy" className="underline underline-offset-2 hover:text-ink2">
            privacy notice
          </a>
          .
        </p>
      </div>
    </form>
  );
}
