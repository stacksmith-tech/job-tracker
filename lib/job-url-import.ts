import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { WorkMode } from "@prisma/client";
import { stripHtml } from "@/lib/job-matcher";
import { titleCaseCompany } from "@/lib/job-feeds";

export type ImportedJobMeta = {
  company: string;
  role: string;
  url: string;
  location: string | null;
  workMode: WorkMode | null;
  salaryRange: string | null;
  descriptionText: string;
  source: "greenhouse" | "lever" | "ashby" | "json-ld" | "meta";
};

const FETCH_TIMEOUT_MS = 7000;
const MAX_REDIRECTS = 5;
const MAX_HTML_BYTES = 512 * 1024;

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((segment) => Number(segment));
  if (
    parts.length !== 4 ||
    parts.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
  ) {
    return true;
  }
  const [a, b, c] = parts as [number, number, number, number];
  if (a === 0) return true; // 0.0.0.0/8 ("this" network)
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 (IETF protocol)
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmark)
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved + broadcast
  return false;
}

function expandIpv6(rawIp: string): number[] | null {
  const withoutZone = rawIp.split("%")[0]!.toLowerCase();
  const doubleColonParts = withoutZone.split("::");
  if (doubleColonParts.length > 2) return null;

  const parseSide = (part: string): number[] | null => {
    if (!part) return [];
    const tokens = part.split(":");
    const out: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]!;
      if (token.includes(".")) {
        if (i !== tokens.length - 1 || isIP(token) !== 4) return null;
        const octets = token.split(".").map(Number);
        out.push(((octets[0]! << 8) | octets[1]!) >>> 0);
        out.push(((octets[2]! << 8) | octets[3]!) >>> 0);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
        out.push(Number.parseInt(token, 16));
      }
    }
    return out;
  };

  const left = parseSide(doubleColonParts[0]!);
  if (!left) return null;

  if (doubleColonParts.length === 1) {
    return left.length === 8 ? left : null;
  }

  const right = parseSide(doubleColonParts[1]!);
  if (!right) return null;

  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function ipv4FromHextets(hi: number, lo: number): string {
  return `${(hi >>> 8) & 0xff}.${hi & 0xff}.${(lo >>> 8) & 0xff}.${lo & 0xff}`;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, "");
  const withoutZone = ip.split("%")[0] ?? "";
  const version = isIP(withoutZone);
  if (version === 4) {
    return isPrivateOrReservedIpv4(withoutZone);
  }
  if (version !== 6) {
    return true;
  }

  const groups = expandIpv6(withoutZone);
  if (!groups) return true;

  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];

  // Unspecified (::) and loopback (::1)
  const firstSixZero =
    g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0;
  if (firstSixZero && g6 === 0 && (g7 === 0 || g7 === 1)) {
    return true;
  }
  // IPv4-compatible IPv6 (::a.b.c.d)
  if (firstSixZero) {
    return isPrivateOrReservedIpv4(ipv4FromHextets(g6, g7));
  }
  // IPv4-mapped IPv6 (::ffff:a.b.c.d)
  if (
    g0 === 0 &&
    g1 === 0 &&
    g2 === 0 &&
    g3 === 0 &&
    g4 === 0 &&
    g5 === 0xffff
  ) {
    return isPrivateOrReservedIpv4(ipv4FromHextets(g6, g7));
  }
  // Well-known NAT64 prefix (64:ff9b::/96)
  if (
    g0 === 0x0064 &&
    g1 === 0xff9b &&
    g2 === 0 &&
    g3 === 0 &&
    g4 === 0 &&
    g5 === 0
  ) {
    return isPrivateOrReservedIpv4(ipv4FromHextets(g6, g7));
  }
  // Unique Local Addresses (fc00::/7)
  if ((g0 & 0xfe00) === 0xfc00) return true;
  // Link-Local (fe80::/10) and deprecated Site-Local (fec0::/10)
  if ((g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) return true;
  // Multicast (ff00::/8)
  if ((g0 & 0xff00) === 0xff00) return true;
  // Documentation (2001:db8::/32)
  if (g0 === 0x2001 && g1 === 0x0db8) return true;

  return false;
}

export function isSafePublicHttpUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }

    const host = parsed.hostname.toLowerCase();
    const bareHost = host.replace(/^\[|\]$/g, "").replace(/\.$/, "");
    if (!bareHost) {
      return null;
    }

    if (
      bareHost === "localhost" ||
      bareHost.endsWith(".localhost") ||
      bareHost.endsWith(".local") ||
      bareHost.endsWith(".internal") ||
      bareHost.endsWith(".home.arpa")
    ) {
      return null;
    }

    if (isIP(bareHost) !== 0) {
      return isPrivateOrReservedIp(bareHost) ? null : parsed;
    }

    // Reject single-label internal hostnames (e.g., "db", "redis", "metadata").
    if (!bareHost.includes(".")) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export async function isPublicResolvableHost(hostname: string): Promise<boolean> {
  const bare = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!bare) return false;
  if (isIP(bare) !== 0) {
    return !isPrivateOrReservedIp(bare);
  }
  try {
    const records = await lookup(bare, { all: true, verbatim: true });
    if (!records || records.length === 0) return false;
    return records.every((record) => !isPrivateOrReservedIp(record.address));
  } catch {
    return false;
  }
}

function isHostOrSubdomain(hostname: string, domain: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return host === domain || host.endsWith(`.${domain}`);
}

async function readResponseTextWithLimit(
  response: Response,
  maxBytes: number
): Promise<string> {
  if (!response.body) {
    return (await response.text()).slice(0, maxBytes);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      const remaining = maxBytes - total;
      if (value.byteLength >= remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        await reader.cancel().catch(() => {});
        break;
      }

      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

async function fetchPublicHtmlSafely(
  initialUrl: URL
): Promise<{ html: string; finalUrl: string } | null> {
  let current = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!(await isPublicResolvableHost(current.hostname))) {
      return null;
    }

    const response = await fetch(current.toString(), {
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": "JobTracker/1.0",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel().catch(() => {});
      if (!location || hop === MAX_REDIRECTS) {
        return null;
      }
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, current);
      } catch {
        return null;
      }
      const safeNext = isSafePublicHttpUrl(nextUrl.toString());
      if (!safeNext) {
        return null;
      }
      current = safeNext;
      continue;
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return null;
    }

    const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
    if (
      contentType &&
      !contentType.includes("text/html") &&
      !contentType.includes("application/xhtml") &&
      !contentType.includes("text/plain")
    ) {
      await response.body?.cancel().catch(() => {});
      return null;
    }

    const html = await readResponseTextWithLimit(response, MAX_HTML_BYTES);
    return { html, finalUrl: current.toString() };
  }

  return null;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractMetaContent(html: string, key: string): string | null {
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`,
      "i"
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`,
      "i"
    ),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      return decodeHtmlEntities(match[1]);
    }
  }
  return null;
}

function findJobPostingObject(node: unknown): Record<string, unknown> | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findJobPostingObject(item);
      if (found) return found;
    }
    return null;
  }

  const record = node as Record<string, unknown>;
  const typeVal = record["@type"];
  const isJob =
    typeVal === "JobPosting" ||
    (Array.isArray(typeVal) && typeVal.includes("JobPosting"));
  if (isJob) return record;

  if (Array.isArray(record["@graph"])) {
    return findJobPostingObject(record["@graph"]);
  }
  return null;
}

function splitRoleAndCompany(title: string, fallbackHost: string): {
  role: string;
  company: string;
} {
  const clean = decodeHtmlEntities(title);
  // Common formats: "Software Engineer at Stripe", "Software Engineer - Stripe", "Software Engineer | Stripe"
  const atMatch = clean.match(/^(.+?)\s+at\s+([^|-]+)(?:\s*[|-].*)?$/i);
  if (atMatch?.[1] && atMatch[2]) {
    return { role: atMatch[1].trim(), company: atMatch[2].trim() };
  }
  const sepParts = clean
    .split(/\s+[|—–-]\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (sepParts.length >= 2) {
    return { role: sepParts[0]!, company: sepParts[sepParts.length - 1]! };
  }
  const hostLabel = fallbackHost
    .replace(/^www\./, "")
    .split(".")[0] ?? "";
  return { role: clean, company: titleCaseCompany(hostLabel) };
}

function normalizeWorkModeValue(raw: unknown): WorkMode | null {
  if (typeof raw !== "string") return null;
  const lower = raw.trim().toLowerCase();
  if (!lower) return null;
  if (lower.includes("hybrid")) return "HYBRID";
  if (
    lower.includes("telecommute") ||
    lower.includes("remote") ||
    lower.includes("work from home")
  ) {
    return "REMOTE";
  }
  if (
    lower.includes("on-site") ||
    lower.includes("onsite") ||
    lower.includes("on site") ||
    lower.includes("in-office") ||
    lower.includes("in office") ||
    lower.includes("in-person") ||
    lower.includes("in person")
  ) {
    return "ONSITE";
  }
  return null;
}

function inferWorkMode(options: {
  explicit?: unknown;
  location?: string | null;
  title?: string | null;
  description?: string | null;
}): WorkMode | null {
  if (Array.isArray(options.explicit)) {
    for (const item of options.explicit) {
      const found = normalizeWorkModeValue(item);
      if (found) return found;
    }
  } else {
    const explicitMode = normalizeWorkModeValue(options.explicit);
    if (explicitMode) return explicitMode;
  }

  const loc = options.location?.trim() ?? "";
  if (loc) {
    const fromLoc = normalizeWorkModeValue(loc);
    if (fromLoc) return fromLoc;
  }

  const title = options.title?.trim() ?? "";
  if (title) {
    if (/\bhybrid\b/i.test(title)) return "HYBRID";
    if (/\bremote\b/i.test(title)) return "REMOTE";
    if (/\b(?:on[\s-]?site|in[\s-]?office)\b/i.test(title)) return "ONSITE";
  }

  const desc = options.description?.slice(0, 1500) ?? "";
  if (desc) {
    if (/\bhybrid\b/i.test(desc)) return "HYBRID";
    if (
      /\b(?:fully\s+remote|100%\s*remote|remote[\s-]first|remote[\s-]only|work\s+from\s+home)\b/i.test(
        desc
      )
    ) {
      return "REMOTE";
    }
    if (/\b(?:on[\s-]?site|in[\s-]?office)\b/i.test(desc)) return "ONSITE";
  }

  return null;
}

function currencySymbol(code: string | undefined): string {
  const upper = (code ?? "USD").trim().toUpperCase();
  switch (upper) {
    case "USD":
    case "$":
      return "$";
    case "EUR":
      return "€";
    case "GBP":
      return "£";
    case "CAD":
      return "CA$";
    case "AUD":
      return "A$";
    default:
      return upper ? `${upper} ` : "$";
  }
}

function formatMoneyAmount(amount: number, symbol: string): string {
  if (amount >= 10_000) {
    const k = amount / 1000;
    const formatted = Number.isInteger(k)
      ? `${k}k`
      : `${Number(k.toFixed(1))}k`;
    return `${symbol}${formatted}`;
  }
  return `${symbol}${Math.round(amount).toLocaleString("en-US")}`;
}

function parseFiniteNumber(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
  if (typeof raw === "string") {
    const cleaned = raw.replace(/[^0-9.]/g, "");
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function extractJsonLdSalaryRange(rawSalary: unknown): string | null {
  if (!rawSalary) return null;
  if (Array.isArray(rawSalary)) {
    for (const item of rawSalary) {
      const found = extractJsonLdSalaryRange(item);
      if (found) return found;
    }
    return null;
  }
  if (typeof rawSalary === "string") {
    const cleaned = decodeHtmlEntities(rawSalary).slice(0, 80);
    return cleaned || null;
  }
  if (typeof rawSalary !== "object") return null;

  const record = rawSalary as Record<string, unknown>;
  const symbol = currencySymbol(
    typeof record.currency === "string" ? record.currency : undefined
  );

  const val = record.value;
  let minNum: number | null = null;
  let maxNum: number | null = null;
  let singleNum: number | null = null;
  let unitText = "";

  if (val && typeof val === "object" && !Array.isArray(val)) {
    const qv = val as Record<string, unknown>;
    minNum = parseFiniteNumber(qv.minValue);
    maxNum = parseFiniteNumber(qv.maxValue);
    singleNum = parseFiniteNumber(qv.value);
    if (typeof qv.unitText === "string") unitText = qv.unitText.trim().toUpperCase();
  } else {
    singleNum = parseFiniteNumber(val);
    minNum = parseFiniteNumber(record.minValue);
    maxNum = parseFiniteNumber(record.maxValue);
    if (typeof record.unitText === "string") {
      unitText = record.unitText.trim().toUpperCase();
    }
  }

  const unitSuffix =
    unitText === "HOUR" || unitText === "HOURLY"
      ? "/hr"
      : unitText === "MONTH" || unitText === "MONTHLY"
        ? "/mo"
        : "";

  if (minNum != null && maxNum != null) {
    const lo = Math.min(minNum, maxNum);
    const hi = Math.max(minNum, maxNum);
    if (lo === hi) {
      return `${formatMoneyAmount(lo, symbol)}${unitSuffix}`.slice(0, 80);
    }
    return `${formatMoneyAmount(lo, symbol)} – ${formatMoneyAmount(hi, symbol)}${unitSuffix}`.slice(
      0,
      80
    );
  }

  const exact = singleNum ?? minNum ?? maxNum;
  if (exact != null) {
    return `${formatMoneyAmount(exact, symbol)}${unitSuffix}`.slice(0, 80);
  }

  return null;
}

function extractTextSalaryRange(text: string): string | null {
  if (!text) return null;
  // Match ranges like "$150,000 - $180,000", "$150k – $180k", "€80k - €100k", "$60 - $80/hr"
  const rangeRe =
    /([$€£]\s?\d{2,3}(?:,\d{3})+(?:\.\d+)?|\b(?:USD|EUR|GBP|CAD)\s?\d{2,3}(?:,\d{3})+|\$\s?\d{2,3}(?:\.\d+)?\s?[kK])\s*(?:-|–|—|to)\s*([$€£]?\s?\d{2,3}(?:,\d{3})+(?:\.\d+)?|\$?\s?\d{2,3}(?:\.\d+)?\s?[kK])(?:\s*\/?\s*(?:yr|year|annually|hr|hour|mo|month))?/i;
  const match = text.match(rangeRe);
  if (!match?.[0]) return null;
  return match[0].replace(/\s+/g, " ").trim().slice(0, 80);
}

export function parseJobPostingHtml(
  html: string,
  url: string
): ImportedJobMeta | null {
  const parsedUrl = isSafePublicHttpUrl(url);
  const fallbackHost = parsedUrl?.hostname ?? "";

  // 1. Try JSON-LD JobPosting structured data
  const scriptRegex =
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    const rawJson = match[1]?.trim();
    if (!rawJson) continue;
    try {
      const data = JSON.parse(rawJson);
      const job = findJobPostingObject(data);
      if (!job) continue;

      const role =
        typeof job.title === "string" ? decodeHtmlEntities(job.title) : "";
      let company = "";
      const org = job.hiringOrganization;
      if (typeof org === "string") {
        company = decodeHtmlEntities(org);
      } else if (org && typeof org === "object" && "name" in org) {
        const name = (org as { name?: unknown }).name;
        if (typeof name === "string") company = decodeHtmlEntities(name);
      }

      const descriptionText =
        typeof job.description === "string"
          ? stripHtml(job.description).slice(0, 5000)
          : "";

      let location: string | null = null;
      const loc = job.jobLocation;
      const firstLoc = Array.isArray(loc) ? loc[0] : loc;
      if (firstLoc && typeof firstLoc === "object" && "address" in firstLoc) {
        const addr = (firstLoc as { address?: Record<string, unknown> }).address;
        if (addr && typeof addr === "object") {
          const bits = [addr.addressLocality, addr.addressRegion, addr.addressCountry]
            .filter((v): v is string => typeof v === "string" && v.trim().length > 0);
          if (bits.length > 0) location = bits.join(", ");
        }
      }

      const workMode = inferWorkMode({
        explicit: job.jobLocationType,
        location,
        title: role,
        description: descriptionText,
      });
      const salaryRange =
        extractJsonLdSalaryRange(job.baseSalary ?? job.estimatedSalary) ??
        extractTextSalaryRange(descriptionText);

      if (role && company) {
        return {
          company,
          role,
          url,
          location,
          workMode,
          salaryRange,
          descriptionText,
          source: "json-ld",
        };
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  // 2. Fallback to OpenGraph / <title>
  const ogTitle = extractMetaContent(html, "og:title");
  const ogSite = extractMetaContent(html, "og:site_name");
  const ogDesc =
    extractMetaContent(html, "og:description") ??
    extractMetaContent(html, "description") ??
    "";
  const titleTagMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const rawTitle = ogTitle ?? (titleTagMatch?.[1] ? decodeHtmlEntities(titleTagMatch[1]) : "");

  if (!rawTitle) return null;

  const split = splitRoleAndCompany(rawTitle, fallbackHost);
  const company = ogSite?.trim() || split.company;
  const role = split.role;
  if (!role || !company) return null;

  const descriptionText = stripHtml(`${ogDesc} ${rawTitle}`).slice(0, 3000);
  const workMode = inferWorkMode({
    title: rawTitle,
    description: ogDesc,
  });
  const salaryRange = extractTextSalaryRange(`${rawTitle} ${ogDesc}`);

  return {
    company,
    role,
    url,
    location: null,
    workMode,
    salaryRange,
    descriptionText,
    source: "meta",
  };
}

async function fetchJsonWithTimeout<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "JobTracker/1.0",
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

export async function fetchJobFromUrl(
  rawUrl: string
): Promise<ImportedJobMeta | null> {
  const parsed = isSafePublicHttpUrl(rawUrl);
  if (!parsed) return null;
  const href = parsed.toString();

  // 1. Greenhouse job URL: boards.greenhouse.io/<slug>/jobs/<id> or job-boards.greenhouse.io/<slug>/jobs/<id>
  const ghMatch = parsed.pathname.match(/^\/([^/]+)\/jobs\/(\d+)/);
  if (
    isHostOrSubdomain(parsed.hostname, "greenhouse.io") &&
    ghMatch?.[1] &&
    ghMatch[2]
  ) {
    try {
      const data = await fetchJsonWithTimeout<{
        title?: string;
        content?: string;
        location?: { name?: string };
        absolute_url?: string;
      }>(
        `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(ghMatch[1])}/jobs/${encodeURIComponent(ghMatch[2])}`
      );
      if (data.title) {
        const safeUrl =
          (data.absolute_url ? isSafePublicHttpUrl(data.absolute_url)?.toString() : null) ??
          href;
        const location = data.location?.name?.trim() || null;
        const role = decodeHtmlEntities(data.title);
        const descriptionText = stripHtml(data.content ?? "").slice(0, 5000);
        return {
          company: titleCaseCompany(ghMatch[1]),
          role,
          url: safeUrl,
          location,
          workMode: inferWorkMode({
            location,
            title: role,
            description: descriptionText,
          }),
          salaryRange: extractTextSalaryRange(descriptionText),
          descriptionText,
          source: "greenhouse",
        };
      }
    } catch {
      // Fall through to HTML parsing
    }
  }

  // 2. Lever job URL: jobs.lever.co/<slug>/<postingId>
  const leverMatch = parsed.pathname.match(/^\/([^/]+)\/([a-f0-9-]{8,})/i);
  if (
    isHostOrSubdomain(parsed.hostname, "lever.co") &&
    leverMatch?.[1] &&
    leverMatch[2]
  ) {
    try {
      const data = await fetchJsonWithTimeout<{
        text?: string;
        descriptionPlain?: string;
        hostedUrl?: string;
        workplaceType?: string;
        categories?: { location?: string };
        salaryRange?: { min?: number; max?: number; currency?: string; interval?: string };
      }>(
        `https://api.lever.co/v0/postings/${encodeURIComponent(leverMatch[1])}/${encodeURIComponent(leverMatch[2])}`
      );
      if (data.text) {
        const safeUrl =
          (data.hostedUrl ? isSafePublicHttpUrl(data.hostedUrl)?.toString() : null) ??
          href;
        const location = data.categories?.location?.trim() || null;
        const role = data.text.trim();
        const descriptionText = (data.descriptionPlain ?? "").slice(0, 5000);
        const leverSalary = data.salaryRange
          ? extractJsonLdSalaryRange({
              currency: data.salaryRange.currency,
              minValue: data.salaryRange.min,
              maxValue: data.salaryRange.max,
              unitText: data.salaryRange.interval,
            })
          : null;
        return {
          company: titleCaseCompany(leverMatch[1]),
          role,
          url: safeUrl,
          location,
          workMode: inferWorkMode({
            explicit: data.workplaceType,
            location,
            title: role,
            description: descriptionText,
          }),
          salaryRange: leverSalary ?? extractTextSalaryRange(descriptionText),
          descriptionText,
          source: "lever",
        };
      }
    } catch {
      // Fall through to HTML parsing
    }
  }

  // 3. Ashby job URL: jobs.ashbyhq.com/<slug>/<jobId>
  const ashbyMatch = parsed.pathname.match(/^\/([^/]+)\/([a-f0-9-]{8,})/i);
  if (
    isHostOrSubdomain(parsed.hostname, "ashbyhq.com") &&
    ashbyMatch?.[1] &&
    ashbyMatch[2]
  ) {
    try {
      const data = await fetchJsonWithTimeout<{
        jobs?: Array<{
          id: string;
          title: string;
          jobUrl: string;
          location?: string;
          isRemote?: boolean;
          workplaceType?: string;
          compensation?: { compensationTierSummary?: string };
          descriptionPlain?: string;
        }>;
      }>(
        `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(ashbyMatch[1])}`
      );
      const found = (data.jobs ?? []).find((j) => j.id === ashbyMatch[2]);
      if (found) {
        const safeUrl =
          (found.jobUrl ? isSafePublicHttpUrl(found.jobUrl)?.toString() : null) ??
          href;
        const location = found.location?.trim() || null;
        const role = found.title.trim();
        const descriptionText = (found.descriptionPlain ?? "").slice(0, 5000);
        const explicitMode =
          found.workplaceType ?? (found.isRemote ? "REMOTE" : undefined);
        const ashbySalary =
          found.compensation?.compensationTierSummary?.trim().slice(0, 80) ||
          null;
        return {
          company: titleCaseCompany(ashbyMatch[1]),
          role,
          url: safeUrl,
          location,
          workMode: inferWorkMode({
            explicit: explicitMode,
            location,
            title: role,
            description: descriptionText,
          }),
          salaryRange: ashbySalary ?? extractTextSalaryRange(descriptionText),
          descriptionText,
          source: "ashby",
        };
      }
    } catch {
      // Fall through to HTML parsing
    }
  }

  // 4. Generic public page HTML (JSON-LD JobPosting or OpenGraph)
  try {
    const fetched = await fetchPublicHtmlSafely(parsed);
    if (!fetched) return null;
    return parseJobPostingHtml(fetched.html, fetched.finalUrl);
  } catch {
    return null;
  }
}
