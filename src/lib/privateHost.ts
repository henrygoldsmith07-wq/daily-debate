// Canonical private / link-local host guard.
//
// One definition shared by every place that decides whether a host is safe to
// fetch (sourceRetrieval.ts) or legitimate as public evidence (evidence.ts).
// The two used to carry separate copies and drifted: the fetch guard learned
// IPv4-compatible IPv6 and CGNAT/multicast ranges while the evidence guard
// kept accepting them as public citations.

function isDottedQuad(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
}

// Numeric check for IP literals. WHATWG URL canonicalisation already expands
// hex/octal/decimal IPv4 forms (http://0x7f000001 → 127.0.0.1) before this
// runs, so dotted-quad range tests are sufficient here.
export function isPrivateAddress(address: string): boolean {
  const a = address.toLowerCase().replace(/^\[|\]$/g, "");

  const mapped = a.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  // IPv4-compatible IPv6 (::a.b.c.d, canonicalised by URL to ::xxxx:xxxx)
  // denotes the same IPv4 address and must pass the v4 range checks below.
  const compatDotted = a.match(/^::(\d{1,3}(?:\.\d{1,3}){3})$/);
  const compatHex = a.match(/^::([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  let compatV4: string | null = null;
  if (compatDotted) {
    compatV4 = compatDotted[1];
  } else if (compatHex) {
    const n = (parseInt(compatHex[1], 16) << 16) | parseInt(compatHex[2], 16);
    compatV4 = `${n >>> 24}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`;
  }
  const v4 = mapped ? mapped[1] : isDottedQuad(a) ? a : compatV4;
  if (v4) {
    const parts = v4.split(".").map(Number);
    if (parts.some((p) => Number.isNaN(p) || p > 255)) return true; // malformed → hostile
    const [o1, o2] = parts;
    if (o1 === 0 || o1 === 10 || o1 === 127) return true; // this-host, private, loopback
    if (o1 === 169 && o2 === 254) return true; // link-local incl. cloud metadata
    if (o1 === 172 && o2 >= 16 && o2 <= 31) return true; // private
    if (o1 === 192 && o2 === 168) return true; // private
    if (o1 === 100 && o2 >= 64 && o2 <= 127) return true; // CGNAT
    if (o1 === 192 && o2 === 0) return true; // 192.0.0.0/24
    if (o1 === 198 && (o2 === 18 || o2 === 19)) return true; // benchmarking
    if (o1 >= 224) return true; // multicast + reserved
    return false;
  }

  // IPv6
  if (a === "::" || a === "::1") return true;
  if (/^f[cd][0-9a-f]{2}:/.test(a)) return true; // fc00::/7 unique local
  if (/^fe[89ab][0-9a-f]:/.test(a)) return true; // fe80::/10 link-local
  if (a.startsWith("::ffff:")) return true; // any other IPv4-mapped form → conservative
  return false;
}

// Hosts that must never be fetched server-side: loopback, RFC1918 private
// ranges, link-local (incl. the 169.254.169.254 metadata endpoint), IPv6
// unique-local, mDNS names, and any IP literal that resolves to those ranges.
// SSRF guard for every outbound fetch.
const PRIVATE_HOST_PATTERNS: RegExp[] = [
  /^localhost$/,
  /\.localhost$/, // RFC 6761: every *.localhost name is loopback
  /\.local$/,
  /\.internal$/,
  /^metadata\.google\.internal$/,
  /^0\.0\.0\.0$/,
];

export function isPrivateHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.$/, "");
  if (PRIVATE_HOST_PATTERNS.some((re) => re.test(host))) return true;
  if (isDottedQuad(host) || host.includes(":")) return isPrivateAddress(host);
  return false;
}
