import { describe, expect, it } from "vitest";
import {
  extractEvidenceUrls,
  inferSourceFromUrl,
  inspectSubmittedEvidence,
  isPublicEvidenceHost,
  validateUserEvidence,
} from "./evidence";

describe("submitted evidence inspection", () => {
  it("extracts and validates https sources without treating them as proof", () => {
    const inspection = inspectSubmittedEvidence("According to NREL data, costs fell. https://www.nrel.gov/research/report.");
    expect(inspection.status).toBe("verifiable");
    expect(inspection.urls).toEqual(["https://www.nrel.gov/research/report"]);
    expect(inspection.sources[0].sourceName).toBe("NREL");
    expect(inferSourceFromUrl("https://www.nrel.gov/research/report")).toBe("NREL");
  });

  it("distinguishes an evidence cue that still needs a source", () => {
    const inspection = inspectSubmittedEvidence("A study shows that the policy works.");
    expect(inspection.status).toBe("needs-source");
    expect(inspection.hasEvidenceCue).toBe(true);
  });

  it("returns invalid for non-https source URLs", () => {
    const inspection = inspectSubmittedEvidence("See http://example.com/report for the data.");
    expect(extractEvidenceUrls("See http://example.com/report")).toEqual([]);
    expect(inspection.status).toBe("needs-source");
    expect(validateUserEvidence({ url: "http://example.com/report" })).toContain("url must be https");
  });
});

describe("public evidence host rule", () => {
  // The evidence guard used to hand-roll its own private-host checks and
  // drifted from the hardened fetch guard (privateHost.ts): trailing-dot local
  // names, CGNAT/benchmarking/multicast IPv4 and IPv4-mapped/compatible IPv6
  // all passed as public citations.
  it.each([
    ["https://localhost./internal", "trailing-dot loopback"],
    ["https://foo.localhost/report", "RFC 6761 localhost subdomain"],
    ["https://foo.local./report", "trailing-dot mDNS"],
    ["https://intranet.internal./report", "trailing-dot internal"],
    ["https://[::ffff:127.0.0.1]/admin", "IPv4-mapped loopback"],
    ["https://[::ffff:169.254.169.254]/latest/meta-data", "IPv4-mapped metadata"],
    ["https://[::7f00:1]/admin", "IPv4-compatible loopback"],
    ["https://[::]/", "unspecified IPv6"],
    ["https://[febf::1]/", "link-local upper bound"],
    ["https://100.64.0.1/report", "CGNAT"],
    ["https://198.18.0.1/report", "benchmarking range"],
    ["https://192.0.0.1/report", "IETF protocol assignments"],
    ["https://224.0.0.1/report", "multicast"],
    ["https://255.255.255.255/report", "broadcast"],
    ["https://0.0.0.0/report", "this-host"],
  ])("refuses %s (%s) as public evidence", (url) => {
    expect(isPublicEvidenceHost(url)).toBe(false);
    expect(validateUserEvidence({ url })).toContain("url must be a public host");
  });

  it("refuses a malformed IPv4 literal", () => {
    expect(isPublicEvidenceHost("https://256.1.1.1/report")).toBe(false);
    expect(validateUserEvidence({ url: "https://256.1.1.1/report" })).toContain("url is not a valid URL");
  });

  it.each([
    "https://www.nature.com/articles/123",
    "https://example.com/report",
    "https://sub.example.co.uk/report",
    "https://[2606:4700:4700::1111]/",
  ])("accepts %s as public evidence", (url) => {
    expect(isPublicEvidenceHost(url)).toBe(true);
    expect(validateUserEvidence({ url })).toHaveLength(0);
  });

  it("keeps bracketed IPv6 literals intact when extracting URLs from text", () => {
    expect(extractEvidenceUrls("See https://[2606:4700:4700::1111]/report for data.")).toEqual([
      "https://[2606:4700:4700::1111]/report",
    ]);
    // The full literal reaches the host guard instead of being truncated at
    // the closing bracket and failing as a malformed URL.
    const privateLiteral = inspectSubmittedEvidence("A study says so. https://[::ffff:127.0.0.1]/admin");
    expect(privateLiteral.urls).toEqual(["https://[::ffff:127.0.0.1]/admin"]);
    expect(privateLiteral.errors).toContain("url must be a public host");
    expect(privateLiteral.status).toBe("invalid");
  });

  it("still rejects a trailing-dot local host in submitted argument text", () => {
    const inspection = inspectSubmittedEvidence("According to the report: https://localhost./internal");
    expect(inspection.status).toBe("invalid");
    expect(inspection.errors).toContain("url must be a public host");
  });
});
