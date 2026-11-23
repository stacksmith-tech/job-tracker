import { stripHtml } from "@/lib/job-matcher";
import { titleCaseCompany } from "@/lib/job-feeds";

export type ImportedJobMeta = {
  company: string;
  role: string;
  url: string;
  location: string | null;
  descriptionText: string;
  source: "greenhouse" | "lever" | "ashby" | "json-ld" | "meta";
};

const FETCH_TIMEOUT_MS = 7000;

export function isSafePublicHttpUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host === "[::1]" ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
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

      if (role && company) {
        return {
          company,
          role,
          url,
          location,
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

  return {
    company,
    role,
    url,
    location: null,
    descriptionText: stripHtml(`${ogDesc} ${rawTitle}`).slice(0, 3000),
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
  if (parsed.hostname.endsWith("greenhouse.io") && ghMatch?.[1] && ghMatch[2]) {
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
        return {
          company: titleCaseCompany(ghMatch[1]),
          role: decodeHtmlEntities(data.title),
          url: data.absolute_url || href,
          location: data.location?.name?.trim() || null,
          descriptionText: stripHtml(data.content ?? "").slice(0, 5000),
          source: "greenhouse",
        };
      }
    } catch {
      // Fall through to HTML parsing
    }
  }

  // 2. Lever job URL: jobs.lever.co/<slug>/<postingId>
  const leverMatch = parsed.pathname.match(/^\/([^/]+)\/([a-f0-9-]{8,})/i);
  if (parsed.hostname.endsWith("lever.co") && leverMatch?.[1] && leverMatch[2]) {
    try {
      const data = await fetchJsonWithTimeout<{
        text?: string;
        descriptionPlain?: string;
        hostedUrl?: string;
        categories?: { location?: string };
      }>(
        `https://api.lever.co/v0/postings/${encodeURIComponent(leverMatch[1])}/${encodeURIComponent(leverMatch[2])}`
      );
      if (data.text) {
        return {
          company: titleCaseCompany(leverMatch[1]),
          role: data.text.trim(),
          url: data.hostedUrl || href,
          location: data.categories?.location?.trim() || null,
          descriptionText: (data.descriptionPlain ?? "").slice(0, 5000),
          source: "lever",
        };
      }
    } catch {
      // Fall through to HTML parsing
    }
  }

  // 3. Ashby job URL: jobs.ashbyhq.com/<slug>/<jobId>
  const ashbyMatch = parsed.pathname.match(/^\/([^/]+)\/([a-f0-9-]{8,})/i);
  if (parsed.hostname.endsWith("ashbyhq.com") && ashbyMatch?.[1] && ashbyMatch[2]) {
    try {
      const data = await fetchJsonWithTimeout<{
        jobs?: Array<{
          id: string;
          title: string;
          jobUrl: string;
          location?: string;
          descriptionPlain?: string;
        }>;
      }>(
        `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(ashbyMatch[1])}`
      );
      const found = (data.jobs ?? []).find((j) => j.id === ashbyMatch[2]);
      if (found) {
        return {
          company: titleCaseCompany(ashbyMatch[1]),
          role: found.title.trim(),
          url: found.jobUrl || href,
          location: found.location?.trim() || null,
          descriptionText: (found.descriptionPlain ?? "").slice(0, 5000),
          source: "ashby",
        };
      }
    } catch {
      // Fall through to HTML parsing
    }
  }

  // 4. Generic public page HTML (JSON-LD JobPosting or OpenGraph)
  try {
    const response = await fetch(href, {
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": "JobTracker/1.0",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const html = (await response.text()).slice(0, 500_000);
    return parseJobPostingHtml(html, href);
  } catch {
    return null;
  }
}
