// User-attached evidence: let debaters bring their own sources.
// Stored alongside turns (solo) or match turns (pvp) and surfaced to the judge.
// Offline-validated; live URL reachability is a future async check.

import { isPrivateHost } from "./privateHost";

export interface UserEvidence {
  url: string; // must be https, root or article; we verify shape not reachability offline
  title?: string;
  excerpt?: string; // ≤300 chars
  sourceName?: string; // optional: institution inferred from hostname
}

export type EvidenceInspectionStatus = "verifiable" | "needs-source" | "invalid" | "not-evidence";

/**
 * Cheap evidence-path output for the structural router. This deliberately
 * checks source shape and attribution cues only; it does not decide whether a
 * cited source supports the speaker's political or controversial position.
 */
export interface SubmittedEvidenceInspection {
  status: EvidenceInspectionStatus;
  urls: string[];
  sources: UserEvidence[];
  errors: string[];
  hasEvidenceCue: boolean;
}

// Bracketed IPv6 literals contain `]`, which must stay part of the URL rather
// than ending the match early (https://[::1]/admin is one URL, not a broken
// prefix that skips the host guard).
const URL_RE = /https:\/\/(?:\[[0-9a-f:.]+\]|[^\s<>"')\]]+)[^\s<>"')\]]*/gi;
const EVIDENCE_CUE_RE = /\b(?:according to|study|studies|data|report(?:ed)?|survey|research|analysis|estimate[ds]?|source[ds]?|\d{2,}(?:\.\d+)?%|\$\d[\d,.]*)\b/i;

/** Extract https URLs without fetching them or treating the URL as proof. */
export function extractEvidenceUrls(text: string): string[] {
  const seen = new Set<string>();
  for (const raw of text.match(URL_RE) ?? []) {
    const url = raw.replace(/[.,;:!?]+$/g, "");
    if (url && !seen.has(url)) seen.add(url);
  }
  return [...seen];
}

/**
 * Inspect a submitted argument for the evidence-verification path. The
 * result is deterministic and safe to run before any model judge.
 */
export function inspectSubmittedEvidence(text: string): SubmittedEvidenceInspection {
  const clean = text.trim();
  const urls = extractEvidenceUrls(clean);
  const sources = urls.map((url) => ({
    url,
    sourceName: inferSourceFromUrl(url) ?? undefined,
  }));
  const errors = sources.flatMap(validateUserEvidence);
  const hasEvidenceCue = EVIDENCE_CUE_RE.test(clean);
  const status: EvidenceInspectionStatus = urls.length
    ? errors.length
      ? "invalid"
      : "verifiable"
    : hasEvidenceCue
      ? "needs-source"
      : "not-evidence";
  return { status, urls, sources, errors, hasEvidenceCue };
}

export function hostnameFor(url: string): string | null {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return null; }
}

export function inferSourceFromUrl(url: string): string | null {
  const h = hostnameFor(url);
  if (!h) return null;
  const map: Record<string, string> = {
    "pewresearch.org": "Pew Research Center",
    "lazard.com": "Lazard",
    "nrel.gov": "NREL",
    "iea.org": "IEA",
    "nist.gov": "NIST",
    "brookings.edu": "Brookings",
    "bruegel.org": "Bruegel",
    "nature.com": "Nature",
    "reuters.com": "Reuters",
    "apnews.com": "AP",
  };
  for (const [host, name] of Object.entries(map)) if (h === host || h.endsWith("."+host)) return name;
  return h;
}

/**
 * Whether a URL can be a legitimate PUBLIC evidence citation.
 *
 * This is the single definition of that rule. It exists because an adversarial
 * or merely confused classifier can label any sentence "evidence": without a
 * host check, text like `Cited: https://localhost/internal` was accepted as a
 * citation, letting a fake citation borrow the authority of a real source.
 * Loopback, private, link-local and dotless hosts can never be public
 * evidence, so they are refused regardless of who supplied them.
 */
export function isPublicEvidenceHost(url: string): boolean {
  const host = hostnameFor(url);
  if (!host) return false;
  // Trailing-dot FQDNs (localhost., foo.local.) resolve to the same local host
  // as their dotless forms, so normalise before the suffix checks.
  const h = host.toLowerCase().replace(/\.$/, "");
  // One shared private-host rule (privateHost.ts) so evidence validation and
  // the fetch guard cannot drift apart: loopback, RFC1918, link-local, CGNAT,
  // multicast/reserved, IPv6 unique-local/link-local, IPv4-mapped and
  // IPv4-compatible IPv6 forms are all refused.
  if (isPrivateHost(h)) return false;
  if (h.endsWith(".lan") || h.endsWith(".home")) return false;
  // IPv6 literals arrive bracketed, e.g. [::1] or [fe80::1]. isPrivateHost
  // already rejected the private ranges; any remaining literal is public.
  if (h.startsWith("[")) return true;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (v4) return true;
  // A registrable public domain always has at least one dot.
  return h.includes(".");
}

export function validateUserEvidence(e: UserEvidence): string[] {
  const errs: string[] = [];
  if (!e.url?.trim()) errs.push("url is required");
  else {
    try {
      const u = new URL(e.url);
      if (u.protocol !== "https:") errs.push("url must be https");
      else if (!isPublicEvidenceHost(e.url)) errs.push("url must be a public host");
      if (e.url.length > 600) errs.push("url too long");
    } catch { errs.push("url is not a valid URL"); }
  }
  if (e.excerpt && e.excerpt.length > 300) errs.push("excerpt must be ≤300 chars");
  if (e.title && e.title.length > 140) errs.push("title must be ≤140 chars");
  return errs;
}
