import {
  jobMatchesLocation,
  makeSnippet,
  stripHtml,
  type DiscoveredJob,
  type JobSource,
} from "@/lib/job-matcher";
import { postingUrl } from "@/lib/job-url";

function safeIsoDateFromEpoch(
  value: number | string | null | undefined,
  unit: "seconds" | "ms"
): string | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return null;
    const ms = unit === "seconds" ? value * 1000 : value;
    const parsed = new Date(ms);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value.trim());
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  return null;
}

function safeFeedUrl(raw: string | null | undefined): string | null {
  return postingUrl(raw);
}

export type FeedSourceFilter =
  | "all"
  | "watchlist"
  | "us-tech"
  | "jobicy"
  | "himalayas"
  | "remotive"
  | "jsearch"
  | "board";

export type FeedFetchResult = {
  jobs: DiscoveredJob[];
  sourcesLoaded: JobSource[];
  warnings: string[];
};

const FETCH_TIMEOUT_MS = 7500;

const CURATED_US_BOARDS: ReadonlyArray<{
  slug: string;
  label: string;
  ats: "greenhouse" | "ashby";
}> = [
  { slug: "stripe", label: "Stripe", ats: "greenhouse" },
  { slug: "cloudflare", label: "Cloudflare", ats: "greenhouse" },
  { slug: "discord", label: "Discord", ats: "greenhouse" },
  { slug: "figma", label: "Figma", ats: "greenhouse" },
  { slug: "coinbase", label: "Coinbase", ats: "greenhouse" },
  { slug: "anthropic", label: "Anthropic", ats: "greenhouse" },
  { slug: "datadog", label: "Datadog", ats: "greenhouse" },
  { slug: "linear", label: "Linear", ats: "ashby" },
];

async function fetchJson<T>(
  url: string,
  options?: { headers?: Record<string, string>; revalidateSeconds?: number }
): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "JobTracker/1.0 (+https://github.com)",
      ...options?.headers,
    },
    next: { revalidate: options?.revalidateSeconds ?? 300 },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

function formatNumericSalary(
  min?: number | null,
  max?: number | null,
  currency = "USD",
  period?: string | null
): string | null {
  const cleanMin = typeof min === "number" && Number.isFinite(min) && min > 0 ? min : null;
  const cleanMax = typeof max === "number" && Number.isFinite(max) && max > 0 ? max : null;
  if (!cleanMin && !cleanMax) return null;

  const symbol =
    currency.toUpperCase() === "USD"
      ? "$"
      : currency.toUpperCase() === "EUR"
        ? "€"
        : currency.toUpperCase() === "GBP"
          ? "£"
          : `${currency.toUpperCase()} `;

  const fmt = (val: number) =>
    val >= 1000 ? `${symbol}${Math.round(val / 1000)}k` : `${symbol}${Math.round(val)}`;

  const reference = cleanMax ?? cleanMin ?? 0;
  const suffix =
    period?.toLowerCase().includes("hour") || (reference > 0 && reference < 250)
      ? "/hr"
      : "";

  if (cleanMin && cleanMax && cleanMin !== cleanMax) {
    return `${fmt(cleanMin)} – ${fmt(cleanMax)}${suffix}`;
  }
  return `${fmt(cleanMin ?? cleanMax ?? 0)}${suffix}`;
}

type HimalayasResponse = {
  jobs?: Array<{
    guid?: string;
    title?: string;
    excerpt?: string;
    description?: string;
    companyName?: string;
    companyLogo?: string;
    employmentType?: string;
    minSalary?: number | null;
    maxSalary?: number | null;
    salaryPeriod?: string | null;
    currency?: string | null;
    locationRestrictions?: string[];
    categories?: string[];
    pubDate?: number | string | null;
    applicationLink?: string;
  }>;
};

function formatHimalayasLocation(restrictions?: string[]): string {
  if (!restrictions || restrictions.length === 0) {
    return "Remote (Worldwide)";
  }
  const hasUS = restrictions.some((loc) =>
    /^(united states|usa|us|north america)$/i.test(loc.trim())
  );
  if (hasUS && restrictions.length === 1) {
    return "Remote - US";
  }
  if (hasUS && restrictions.length <= 3) {
    return `Remote (${restrictions.join(", ")})`;
  }
  if (hasUS) {
    return `Remote - US + ${restrictions.length - 1} more`;
  }
  if (restrictions.length <= 2) {
    return `Remote (${restrictions.join(", ")})`;
  }
  return `Remote (${restrictions.slice(0, 2).join(", ")} +${restrictions.length - 2})`;
}

async function fetchHimalayasJobs(): Promise<DiscoveredJob[]> {
  const data = await fetchJson<HimalayasResponse>(
    "https://himalayas.app/jobs/api?limit=50"
  );
  return (data.jobs ?? [])
    .filter((item) => item.title && item.companyName && safeFeedUrl(item.applicationLink))
    .map((item, idx) => {
      const description = item.description || item.excerpt || "";
      const pubDate = safeIsoDateFromEpoch(item.pubDate, "seconds");
      const rawTags = (item.categories ?? []).map((cat) =>
        cat.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
      );

      return {
        externalId: `himalayas:${item.guid ?? idx}`,
        source: "himalayas" as const,
        company: item.companyName!.trim(),
        role: item.title!.trim(),
        url: safeFeedUrl(item.applicationLink)!,
        logoUrl: safeFeedUrl(item.companyLogo),
        location: formatHimalayasLocation(item.locationRestrictions),
        remote: true,
        salary: formatNumericSalary(
          item.minSalary,
          item.maxSalary,
          item.currency ?? "USD",
          item.salaryPeriod
        ),
        tags: rawTags.slice(0, 5),
        snippet: item.excerpt?.trim() || makeSnippet(description),
        searchText: stripHtml(description).slice(0, 4000),
        publishedAt: pubDate,
      };
    });
}

type JobicyResponse = {
  jobs?: Array<{
    id: number | string;
    url?: string;
    jobTitle?: string;
    companyName?: string;
    companyLogo?: string;
    jobIndustry?: string[];
    jobType?: string[];
    jobGeo?: string;
    jobLevel?: string;
    jobExcerpt?: string;
    jobDescription?: string;
    pubDate?: string;
    salaryMin?: number | null;
    salaryMax?: number | null;
    salaryCurrency?: string | null;
    salaryPeriod?: string | null;
  }>;
};

async function fetchJobicyJobs(query?: string): Promise<DiscoveredJob[]> {
  const params = new URLSearchParams({
    count: "50",
    industry: "dev",
    geo: "usa",
  });
  if (query?.trim() && query.trim().length >= 2) {
    params.set("tag", query.trim());
  }

  let data: JobicyResponse;
  try {
    data = await fetchJson<JobicyResponse>(
      `https://jobicy.com/api/v2/remote-jobs?${params.toString()}`
    );
  } catch {
    // Jobicy returns 4xx if a very specific tag has 0 results; fall back to unfiltered USA dev feed
    data = await fetchJson<JobicyResponse>(
      "https://jobicy.com/api/v2/remote-jobs?count=50&industry=dev&geo=usa"
    );
  }

  return (data.jobs ?? [])
    .filter((item) => item.jobTitle && item.companyName && safeFeedUrl(item.url))
    .map((item) => {
      const description = item.jobDescription || item.jobExcerpt || "";
      const geo = item.jobGeo?.trim() || "USA";
      const location =
        geo.toUpperCase() === "USA" ? "Remote - US" : `Remote (${geo})`;
      const tags = [
        ...(item.jobIndustry ?? []).map((t) => stripHtml(t)),
        item.jobLevel && item.jobLevel !== "Any" ? item.jobLevel : null,
      ].filter((v): v is string => Boolean(v));

      return {
        externalId: `jobicy:${item.id}`,
        source: "jobicy" as const,
        company: stripHtml(item.companyName!),
        role: stripHtml(item.jobTitle!),
        url: safeFeedUrl(item.url)!,
        logoUrl: safeFeedUrl(item.companyLogo),
        location,
        remote: true,
        salary: formatNumericSalary(
          item.salaryMin,
          item.salaryMax,
          item.salaryCurrency ?? "USD",
          item.salaryPeriod
        ),
        tags: tags.slice(0, 5),
        snippet: item.jobExcerpt ? stripHtml(item.jobExcerpt) : makeSnippet(description),
        searchText: stripHtml(description).slice(0, 4000),
        publishedAt: item.pubDate ?? null,
      };
    });
}

type RemotiveResponse = {
  jobs?: Array<{
    id: number;
    url: string;
    title: string;
    company_name: string;
    company_logo?: string;
    category?: string;
    tags?: string[];
    publication_date?: string;
    candidate_required_location?: string;
    salary?: string;
    description?: string;
  }>;
};

async function fetchRemotiveJobs(query?: string): Promise<DiscoveredJob[]> {
  const params = new URLSearchParams({
    category: "software-dev",
    limit: "50",
  });
  if (query?.trim()) {
    params.set("search", query.trim());
  }
  const data = await fetchJson<RemotiveResponse>(
    `https://remotive.com/api/remote-jobs?${params.toString()}`
  );
  return (data.jobs ?? [])
    .filter((item) => item.title && item.company_name && safeFeedUrl(item.url))
    .map((item) => {
      const description = item.description ?? "";
      return {
        externalId: `remotive:${item.id}`,
        source: "remotive" as const,
        company: item.company_name.trim(),
        role: item.title.trim(),
        url: safeFeedUrl(item.url)!,
        logoUrl: safeFeedUrl(item.company_logo),
        location: item.candidate_required_location?.trim() || "Remote",
        remote: true,
        salary: item.salary?.trim() || null,
        tags: (item.tags ?? []).slice(0, 6),
        snippet: makeSnippet(description),
        searchText: stripHtml(description).slice(0, 4000),
        publishedAt: item.publication_date ?? null,
      };
    });
}

type JSearchResponse = {
  data?: Array<{
    job_id?: string;
    employer_name?: string;
    employer_logo?: string | null;
    job_publisher?: string | null;
    job_title?: string;
    job_apply_link?: string;
    job_description?: string;
    job_is_remote?: boolean;
    job_city?: string | null;
    job_state?: string | null;
    job_country?: string | null;
    job_posted_at_datetime_utc?: string | null;
    job_min_salary?: number | null;
    job_max_salary?: number | null;
    job_salary_currency?: string | null;
    job_salary_period?: string | null;
  }>;
};

export function isJSearchConfigured(): boolean {
  return Boolean(process.env.JSEARCH_API_KEY?.trim());
}

async function fetchJSearchJobs(
  query?: string,
  location?: string,
  remoteOnly?: boolean
): Promise<DiscoveredJob[]> {
  const apiKey = process.env.JSEARCH_API_KEY?.trim();
  if (!apiKey) return [];

  const rolePart = query?.trim() || "software engineer";
  const locPart =
    location?.trim() &&
    location.trim().toLowerCase() !== "remote" &&
    location.trim().toLowerCase() !== "all"
      ? ` in ${location.trim()}`
      : " in United States";

  const params = new URLSearchParams({
    query: `${rolePart}${locPart}`,
    page: "1",
    num_pages: "1",
    country: "us",
  });
  if (remoteOnly || location?.trim().toLowerCase() === "remote") {
    params.set("work_from_home", "true");
  }

  const data = await fetchJson<JSearchResponse>(
    `https://jsearch.p.rapidapi.com/search?${params.toString()}`,
    {
      headers: {
        "X-RapidAPI-Key": apiKey,
        "X-RapidAPI-Host": "jsearch.p.rapidapi.com",
      },
      revalidateSeconds: 600,
    }
  );

  return (data.data ?? [])
    .filter(
      (item) =>
        item.job_title && item.employer_name && safeFeedUrl(item.job_apply_link)
    )
    .map((item, idx) => {
      const cityState = [item.job_city, item.job_state]
        .filter(Boolean)
        .join(", ");
      const formattedLoc = item.job_is_remote
        ? cityState
          ? `Remote (${cityState})`
          : "Remote - US"
        : cityState || item.job_country || "United States";
      const description = item.job_description ?? "";
      const tags = item.job_publisher ? [item.job_publisher] : ["JSearch"];

      return {
        externalId: `jsearch:${item.job_id ?? idx}`,
        source: "jsearch" as const,
        company: item.employer_name!.trim(),
        role: item.job_title!.trim(),
        url: safeFeedUrl(item.job_apply_link)!,
        logoUrl: safeFeedUrl(item.employer_logo),
        location: formattedLoc,
        remote: Boolean(item.job_is_remote),
        salary: formatNumericSalary(
          item.job_min_salary,
          item.job_max_salary,
          item.job_salary_currency ?? "USD",
          item.job_salary_period
        ),
        tags,
        snippet: makeSnippet(description),
        searchText: stripHtml(description).slice(0, 4000),
        publishedAt: item.job_posted_at_datetime_utc ?? null,
      };
    });
}

type GreenhouseResponse = {
  jobs?: Array<{
    id: number;
    title: string;
    absolute_url: string;
    updated_at?: string;
    location?: { name?: string };
    content?: string;
  }>;
};

type LeverPosting = {
  id: string;
  text: string;
  hostedUrl: string;
  createdAt?: number;
  categories?: { location?: string; team?: string; commitment?: string };
  descriptionPlain?: string;
};

type AshbyResponse = {
  jobs?: Array<{
    id: string;
    title: string;
    jobUrl: string;
    publishedAt?: string;
    location?: string;
    isRemote?: boolean;
    department?: string;
    descriptionPlain?: string;
  }>;
};

export function sanitizeBoardSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/[^/]+\//, "")
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 64);
}

export function titleCaseCompany(slug: string): string {
  return slug
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

async function fetchGreenhouseBoard(
  slug: string,
  options?: { limit?: number; label?: string; revalidateSeconds?: number }
): Promise<DiscoveredJob[]> {
  const data = await fetchJson<GreenhouseResponse>(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`,
    { revalidateSeconds: options?.revalidateSeconds ?? 600 }
  );
  const company = options?.label ?? titleCaseCompany(slug);
  const maxItems = options?.limit ?? 80;
  return (data.jobs ?? [])
    .filter((item) => item.title && safeFeedUrl(item.absolute_url))
    .slice(0, maxItems)
    .map((item) => {
      const location = item.location?.name?.trim() || "Unspecified";
      const description = item.content ?? "";
      return {
        externalId: `greenhouse:${slug}:${item.id}`,
        source: "greenhouse" as const,
        company,
        role: item.title.trim(),
        url: safeFeedUrl(item.absolute_url)!,
        location,
        remote: /remote/i.test(location),
        salary: null,
        tags: ["Greenhouse"],
        snippet: makeSnippet(description),
        searchText: stripHtml(description).slice(0, 4000),
        publishedAt: item.updated_at ?? null,
      };
    });
}

async function fetchLeverBoard(
  slug: string,
  options?: { limit?: number; label?: string }
): Promise<DiscoveredJob[]> {
  const data = await fetchJson<LeverPosting[]>(
    `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`,
    { revalidateSeconds: 600 }
  );
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error("No postings");
  }
  const company = options?.label ?? titleCaseCompany(slug);
  const maxItems = options?.limit ?? 80;
  return data
    .filter((item) => item.text && safeFeedUrl(item.hostedUrl))
    .slice(0, maxItems)
    .map((item) => {
      const location = item.categories?.location?.trim() || "Unspecified";
      const description = item.descriptionPlain ?? "";
      return {
        externalId: `lever:${slug}:${item.id}`,
        source: "lever" as const,
        company,
        role: item.text.trim(),
        url: safeFeedUrl(item.hostedUrl)!,
        location,
        remote: /remote/i.test(location),
        salary: null,
        tags: [item.categories?.team, item.categories?.commitment].filter(
          (v): v is string => Boolean(v)
        ),
        snippet: makeSnippet(description),
        searchText: description.slice(0, 4000),
        publishedAt: safeIsoDateFromEpoch(item.createdAt, "ms"),
      };
    });
}

async function fetchAshbyBoard(
  slug: string,
  options?: { limit?: number; label?: string; revalidateSeconds?: number }
): Promise<DiscoveredJob[]> {
  const data = await fetchJson<AshbyResponse>(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`,
    { revalidateSeconds: options?.revalidateSeconds ?? 600 }
  );
  if (!data.jobs || data.jobs.length === 0) {
    throw new Error("No postings");
  }
  const company = options?.label ?? titleCaseCompany(slug);
  const maxItems = options?.limit ?? 80;
  return data.jobs
    .filter((item) => item.title && safeFeedUrl(item.jobUrl))
    .slice(0, maxItems)
    .map((item) => {
      const location =
        item.location?.trim() || (item.isRemote ? "Remote" : "Unspecified");
      const description = item.descriptionPlain ?? "";
      return {
        externalId: `ashby:${slug}:${item.id}`,
        source: "ashby" as const,
        company,
        role: item.title.trim(),
        url: safeFeedUrl(item.jobUrl)!,
        location,
        remote: Boolean(item.isRemote) || /remote/i.test(location),
        salary: null,
        tags: item.department ? [item.department] : ["Ashby"],
        snippet: makeSnippet(description),
        searchText: description.slice(0, 4000),
        publishedAt: item.publishedAt ?? null,
      };
    });
}

async function fetchCuratedUsTechBoards(): Promise<DiscoveredJob[]> {
  const settled = await Promise.allSettled(
    CURATED_US_BOARDS.map((board) =>
      board.ats === "greenhouse"
        ? fetchGreenhouseBoard(board.slug, {
            limit: 40,
            label: board.label,
            revalidateSeconds: 900,
          })
        : fetchAshbyBoard(board.slug, {
            limit: 40,
            label: board.label,
            revalidateSeconds: 900,
          })
    )
  );

  const combined: DiscoveredJob[] = [];
  for (const res of settled) {
    if (res.status === "fulfilled") {
      combined.push(...res.value);
    }
  }
  return combined;
}

export async function fetchCompanyBoard(
  rawSlug: string,
  preferredAts?: string | null
): Promise<FeedFetchResult> {
  const slug = sanitizeBoardSlug(rawSlug);
  if (!slug) {
    return {
      jobs: [],
      sourcesLoaded: [],
      warnings: [
        "Enter a company board slug (for example: stripe, figma, discord, linear).",
      ],
    };
  }

  const probes =
    preferredAts === "greenhouse"
      ? [fetchGreenhouseBoard(slug)]
      : preferredAts === "lever"
        ? [fetchLeverBoard(slug)]
        : preferredAts === "ashby"
          ? [fetchAshbyBoard(slug)]
          : [
              fetchGreenhouseBoard(slug),
              fetchLeverBoard(slug),
              fetchAshbyBoard(slug),
            ];

  const attempts = await Promise.allSettled(probes);

  const jobs: DiscoveredJob[] = [];
  const sourcesLoaded: JobSource[] = [];

  for (const result of attempts) {
    if (result.status === "fulfilled" && result.value.length > 0) {
      jobs.push(...result.value);
      const src = result.value[0]?.source;
      if (src && !sourcesLoaded.includes(src)) {
        sourcesLoaded.push(src);
      }
    }
  }

  if (jobs.length === 0) {
    return {
      jobs: [],
      sourcesLoaded: [],
      warnings: [
        `No public Greenhouse, Lever, or Ashby board found for "${slug}". Try another slug (e.g. stripe, discord, figma, databricks, linear).`,
      ],
    };
  }

  return { jobs, sourcesLoaded, warnings: [] };
}

export async function fetchJobFeeds(options: {
  source: FeedSourceFilter;
  query?: string;
  location?: string;
  boardSlug?: string;
  watchedCompanies?: Array<{ slug: string; ats: string | null }>;
  remoteOnly?: boolean;
}): Promise<FeedFetchResult> {
  let result: FeedFetchResult;
  const watched = (options.watchedCompanies ?? []).slice(0, 10);

  if (options.source === "board") {
    result = await fetchCompanyBoard(options.boardSlug ?? "");
  } else if (options.source === "watchlist") {
    if (watched.length === 0) {
      result = { jobs: [], sourcesLoaded: [], warnings: [] };
    } else {
      const settled = await Promise.all(
        watched.map((item) => fetchCompanyBoard(item.slug, item.ats))
      );
      const jobs: DiscoveredJob[] = [];
      const sourcesLoaded: JobSource[] = [];
      const warnings: string[] = [];
      for (const boardRes of settled) {
        jobs.push(...boardRes.jobs);
        for (const src of boardRes.sourcesLoaded) {
          if (!sourcesLoaded.includes(src)) sourcesLoaded.push(src);
        }
        if (boardRes.jobs.length === 0 && boardRes.warnings.length > 0) {
          warnings.push(boardRes.warnings[0]!);
        }
      }
      result = { jobs, sourcesLoaded, warnings };
    }
  } else {
    const tasks: Array<{
      label: string;
      source?: JobSource;
      promise: Promise<DiscoveredJob[]>;
    }> = [];

    if (options.source === "all" || options.source === "us-tech") {
      tasks.push({
        label: "US Tech Hubs",
        promise: fetchCuratedUsTechBoards(),
      });
    }
    if (options.source === "all" || options.source === "jobicy") {
      tasks.push({
        label: "Jobicy",
        source: "jobicy",
        promise: fetchJobicyJobs(options.query),
      });
    }
    if (options.source === "all" || options.source === "himalayas") {
      tasks.push({
        label: "Himalayas",
        source: "himalayas",
        promise: fetchHimalayasJobs(),
      });
    }
    if (options.source === "all" || options.source === "remotive") {
      tasks.push({
        label: "Remotive",
        source: "remotive",
        promise: fetchRemotiveJobs(options.query),
      });
    }
    if (
      (options.source === "all" && isJSearchConfigured()) ||
      options.source === "jsearch"
    ) {
      tasks.push({
        label: "JSearch (Indeed / ZipRecruiter / LinkedIn)",
        source: "jsearch",
        promise: fetchJSearchJobs(
          options.query,
          options.location,
          options.remoteOnly
        ),
      });
    }

    if (options.source === "all" && watched.length > 0) {
      const curatedSlugs = new Set(CURATED_US_BOARDS.map((b) => b.slug));
      for (const company of watched) {
        if (curatedSlugs.has(company.slug)) continue;
        tasks.push({
          label: company.slug,
          promise: fetchCompanyBoard(company.slug, company.ats).then(
            (res) => res.jobs
          ),
        });
      }
    }

    const settled = await Promise.allSettled(tasks.map((t) => t.promise));
    const jobs: DiscoveredJob[] = [];
    const sourcesLoaded: JobSource[] = [];
    const warnings: string[] = [];

    settled.forEach((outcome, index) => {
      const task = tasks[index];
      if (outcome.status === "fulfilled") {
        jobs.push(...outcome.value);
        const src = task?.source ?? outcome.value[0]?.source;
        if (src && !sourcesLoaded.includes(src)) sourcesLoaded.push(src);
      } else if (task?.source) {
        warnings.push(`Could not load ${task.label} right now.`);
      }
    });

    if (options.source === "jsearch" && !isJSearchConfigured()) {
      warnings.push(
        "Add JSEARCH_API_KEY in .env.local (RapidAPI JSearch) to pull live Indeed, ZipRecruiter, and LinkedIn results directly."
      );
    }

    result = { jobs, sourcesLoaded, warnings };
  }

  const query = options.query?.trim().toLowerCase() ?? "";
  const locationFilter = options.location?.trim() ?? "";

  const filtered = result.jobs.filter((job) => {
    if (options.remoteOnly && !job.remote) return false;
    if (locationFilter && !jobMatchesLocation(job, locationFilter)) {
      return false;
    }
    if (!query) return true;
    const combined = `${job.company} ${job.role} ${job.location} ${job.tags.join(" ")} ${job.searchText}`.toLowerCase();
    return query.split(/\s+/).every((term) => combined.includes(term));
  });

  return {
    ...result,
    jobs: filtered,
  };
}
