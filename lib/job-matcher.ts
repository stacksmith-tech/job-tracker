export type JobSource = "remotive" | "arbeitnow" | "greenhouse" | "lever" | "ashby";

export type DiscoveredJob = {
  externalId: string;
  source: JobSource;
  company: string;
  role: string;
  url: string;
  location: string;
  remote: boolean;
  salary: string | null;
  tags: string[];
  snippet: string;
  searchText: string;
  publishedAt: string | null;
};

export type MatchProfile = {
  headline?: string | null;
  skills?: string[];
  location?: string | null;
};

export type ScoredJob = Omit<DiscoveredJob, "searchText"> & {
  matchScore: number;
  matchedSkills: string[];
  trackedApplicationId: string | null;
};

export function stripHtml(raw: string): string {
  return raw
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function makeSnippet(text: string, maxLength = 220): string {
  const clean = stripHtml(text);
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength - 1).trimEnd()}…`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function skillMatchesText(skill: string, haystackLower: string): boolean {
  const needle = skill.trim().toLowerCase();
  if (!needle) return false;
  // Use non-alphanumeric boundaries so "go" doesn't match "good" while "c++" / "node.js" still match.
  const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(needle)}([^a-z0-9]|$)`, "i");
  return pattern.test(haystackLower);
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "into",
  "your",
  "senior",
  "junior",
  "staff",
  "lead",
  "principal",
  "mid",
  "level",
]);

function extractHeadlineTokens(headline: string | null | undefined): string[] {
  if (!headline) return [];
  return headline
    .toLowerCase()
    .split(/[^a-z0-9+#.]+/)
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

export function normalizeUrlKey(url: string | null | undefined): string {
  if (!url) return "";
  try {
    const parsed = new URL(url.trim());
    const pathname = parsed.pathname.replace(/\/+$/, "");
    return `${parsed.hostname.toLowerCase()}${pathname.toLowerCase()}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

export function normalizeCompanyRoleKey(company: string, role: string): string {
  return `${company.trim().toLowerCase()}::${role.trim().toLowerCase()}`;
}

export function cleanSkillLabel(raw: string): string {
  return raw.trim().replace(/^[A-Za-z][A-Za-z0-9 &/-]{1,28}:\s*/, "").trim();
}

export function scoreJobAgainstProfile(
  job: DiscoveredJob,
  profile: MatchProfile | null | undefined,
  now: Date = new Date()
): { matchScore: number; matchedSkills: string[] } {
  const skills = (profile?.skills ?? [])
    .map(cleanSkillLabel)
    .filter(Boolean);
  const uniqueSkills = Array.from(
    new Map(skills.map((s) => [s.toLowerCase(), s])).values()
  );

  const haystack = `${job.role} ${job.tags.join(" ")} ${job.searchText}`.toLowerCase();
  const titleLower = job.role.toLowerCase();

  const matchedSkills: string[] = [];
  for (const skill of uniqueSkills) {
    if (skillMatchesText(skill, haystack)) {
      matchedSkills.push(skill);
    }
  }

  let score = 0;

  // Skill match (up to 70 pts; saturates around 6 matched skills or 60% of profile skills)
  if (uniqueSkills.length > 0) {
    const target = Math.max(1, Math.min(uniqueSkills.length, 6));
    const skillRatio = Math.min(1, matchedSkills.length / target);
    score += Math.round(skillRatio * 70);
  }

  // Headline / role alignment (up to 20 pts)
  const headlineTokens = extractHeadlineTokens(profile?.headline);
  if (headlineTokens.length > 0) {
    const hits = headlineTokens.filter((token) =>
      skillMatchesText(token, titleLower)
    ).length;
    score += Math.round(Math.min(1, hits / Math.min(headlineTokens.length, 2)) * 20);
  }

  // Recency bonus (up to 10 pts)
  if (job.publishedAt) {
    const published = new Date(job.publishedAt);
    if (!Number.isNaN(published.getTime())) {
      const ageDays = Math.max(
        0,
        (now.getTime() - published.getTime()) / (1000 * 60 * 60 * 24)
      );
      if (ageDays <= 3) score += 10;
      else if (ageDays <= 7) score += 7;
      else if (ageDays <= 14) score += 4;
    }
  }

  return {
    matchScore: Math.min(100, Math.max(0, score)),
    matchedSkills,
  };
}

export function rankDiscoveredJobs(
  jobs: DiscoveredJob[],
  profile: MatchProfile | null | undefined,
  trackedApplications: Array<{
    id: string;
    company: string;
    role: string;
    url: string | null;
  }>,
  options?: { sort?: "match" | "newest"; now?: Date }
): ScoredJob[] {
  const now = options?.now ?? new Date();
  const sort = options?.sort ?? "match";

  const trackedByUrl = new Map<string, string>();
  const trackedByKey = new Map<string, string>();
  for (const app of trackedApplications) {
    const urlKey = normalizeUrlKey(app.url);
    if (urlKey) trackedByUrl.set(urlKey, app.id);
    trackedByKey.set(normalizeCompanyRoleKey(app.company, app.role), app.id);
  }

  // Deduplicate incoming jobs by URL or company+role.
  const seen = new Set<string>();
  const scored: ScoredJob[] = [];

  for (const job of jobs) {
    const urlKey = normalizeUrlKey(job.url);
    const pairKey = normalizeCompanyRoleKey(job.company, job.role);
    const dedupeKey = urlKey || pairKey;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const { matchScore, matchedSkills } = scoreJobAgainstProfile(job, profile, now);
    const trackedApplicationId =
      (urlKey ? trackedByUrl.get(urlKey) : undefined) ??
      trackedByKey.get(pairKey) ??
      null;

    scored.push({
      externalId: job.externalId,
      source: job.source,
      company: job.company,
      role: job.role,
      url: job.url,
      location: job.location,
      remote: job.remote,
      salary: job.salary,
      tags: job.tags,
      snippet: job.snippet,
      publishedAt: job.publishedAt,
      matchScore,
      matchedSkills,
      trackedApplicationId,
    });
  }

  scored.sort((a, b) => {
    if (sort === "newest") {
      const timeA = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
      const timeB = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
      if (timeB !== timeA) return timeB - timeA;
      return b.matchScore - a.matchScore;
    }
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    const timeA = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
    const timeB = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
    return timeB - timeA;
  });

  return scored;
}
