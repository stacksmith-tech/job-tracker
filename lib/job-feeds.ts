import {
  makeSnippet,
  stripHtml,
  type DiscoveredJob,
  type JobSource,
} from "@/lib/job-matcher";

export type FeedSourceFilter =
  | "all"
  | "watchlist"
  | "remotive"
  | "arbeitnow"
  | "board";

export type FeedFetchResult = {
  jobs: DiscoveredJob[];
  sourcesLoaded: JobSource[];
  warnings: string[];
};

const FETCH_TIMEOUT_MS = 7000;

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "JobTracker/1.0 (+https://github.com)",
    },
    next: { revalidate: 300 },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

type RemotiveResponse = {
  jobs?: Array<{
    id: number;
    url: string;
    title: string;
    company_name: string;
    category?: string;
    tags?: string[];
    publication_date?: string;
    candidate_required_location?: string;
    salary?: string;
    description?: string;
  }>;
};

async function fetchRemotiveJobs(query?: string): Promise<DiscoveredJob[]> {
  const params = new URLSearchParams({ limit: "60" });
  if (query?.trim()) {
    params.set("search", query.trim());
  }
  const data = await fetchJson<RemotiveResponse>(
    `https://remotive.com/api/remote-jobs?${params.toString()}`
  );
  return (data.jobs ?? [])
    .filter((item) => item.title && item.company_name && item.url)
    .map((item) => {
      const description = item.description ?? "";
      return {
        externalId: `remotive:${item.id}`,
        source: "remotive" as const,
        company: item.company_name.trim(),
        role: item.title.trim(),
        url: item.url.trim(),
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

type ArbeitnowResponse = {
  data?: Array<{
    slug: string;
    company_name: string;
    title: string;
    description?: string;
    remote?: boolean;
    url: string;
    tags?: string[];
    location?: string;
    created_at?: number;
  }>;
};

async function fetchArbeitnowJobs(): Promise<DiscoveredJob[]> {
  const data = await fetchJson<ArbeitnowResponse>(
    "https://www.arbeitnow.com/api/job-board-api"
  );
  return (data.data ?? [])
    .slice(0, 60)
    .filter((item) => item.title && item.company_name && item.url)
    .map((item) => {
      const description = item.description ?? "";
      return {
        externalId: `arbeitnow:${item.slug}`,
        source: "arbeitnow" as const,
        company: item.company_name.trim(),
        role: item.title.trim(),
        url: item.url.trim(),
        location: item.location?.trim() || (item.remote ? "Remote" : "On-site"),
        remote: Boolean(item.remote),
        salary: null,
        tags: (item.tags ?? []).slice(0, 6),
        snippet: makeSnippet(description),
        searchText: stripHtml(description).slice(0, 4000),
        publishedAt: item.created_at
          ? new Date(item.created_at * 1000).toISOString()
          : null,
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
    .replace(/[^a-z0-9_-]/g, "");
}

export function titleCaseCompany(slug: string): string {
  return slug
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

async function fetchGreenhouseBoard(slug: string): Promise<DiscoveredJob[]> {
  const data = await fetchJson<GreenhouseResponse>(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`
  );
  const company = titleCaseCompany(slug);
  return (data.jobs ?? []).slice(0, 80).map((item) => {
    const location = item.location?.name?.trim() || "Unspecified";
    const description = item.content ?? "";
    return {
      externalId: `greenhouse:${slug}:${item.id}`,
      source: "greenhouse" as const,
      company,
      role: item.title.trim(),
      url: item.absolute_url,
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

async function fetchLeverBoard(slug: string): Promise<DiscoveredJob[]> {
  const data = await fetchJson<LeverPosting[]>(
    `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`
  );
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error("No postings");
  }
  const company = titleCaseCompany(slug);
  return data.slice(0, 80).map((item) => {
    const location = item.categories?.location?.trim() || "Unspecified";
    const description = item.descriptionPlain ?? "";
    return {
      externalId: `lever:${slug}:${item.id}`,
      source: "lever" as const,
      company,
      role: item.text.trim(),
      url: item.hostedUrl,
      location,
      remote: /remote/i.test(location),
      salary: null,
      tags: [item.categories?.team, item.categories?.commitment].filter(
        (v): v is string => Boolean(v)
      ),
      snippet: makeSnippet(description),
      searchText: description.slice(0, 4000),
      publishedAt: item.createdAt
        ? new Date(item.createdAt).toISOString()
        : null,
    };
  });
}

async function fetchAshbyBoard(slug: string): Promise<DiscoveredJob[]> {
  const data = await fetchJson<AshbyResponse>(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`
  );
  if (!data.jobs || data.jobs.length === 0) {
    throw new Error("No postings");
  }
  const company = titleCaseCompany(slug);
  return data.jobs.slice(0, 80).map((item) => {
    const location = item.location?.trim() || (item.isRemote ? "Remote" : "Unspecified");
    const description = item.descriptionPlain ?? "";
    return {
      externalId: `ashby:${slug}:${item.id}`,
      source: "ashby" as const,
      company,
      role: item.title.trim(),
      url: item.jobUrl,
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

    if (options.source === "all" || options.source === "remotive") {
      tasks.push({
        label: "remotive",
        source: "remotive",
        promise: fetchRemotiveJobs(options.query),
      });
    }
    if (options.source === "all" || options.source === "arbeitnow") {
      tasks.push({
        label: "arbeitnow",
        source: "arbeitnow",
        promise: fetchArbeitnowJobs(),
      });
    }
    if (options.source === "all" && watched.length > 0) {
      for (const company of watched) {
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
        warnings.push(`Could not load ${task.source} feed right now.`);
      }
    });

    result = { jobs, sourcesLoaded, warnings };
  }

  const query = options.query?.trim().toLowerCase() ?? "";
  const filtered = result.jobs.filter((job) => {
    if (options.remoteOnly && !job.remote) return false;
    if (!query) return true;
    const combined = `${job.company} ${job.role} ${job.location} ${job.tags.join(" ")} ${job.searchText}`.toLowerCase();
    return query.split(/\s+/).every((term) => combined.includes(term));
  });

  return {
    ...result,
    jobs: filtered,
  };
}
