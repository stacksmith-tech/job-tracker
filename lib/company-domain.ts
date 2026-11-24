const KNOWN_COMPANY_DOMAINS: Record<string, string> = {
  linear: "linear.app",
  "linear systems": "linear.app",
  notion: "notion.so",
  vercel: "vercel.com",
  stripe: "stripe.com",
  figma: "figma.com",
  discord: "discord.com",
  anthropic: "anthropic.com",
  openai: "openai.com",
  databricks: "databricks.com",
  supabase: "supabase.com",
  neon: "neon.tech",
  resend: "resend.com",
  raycast: "raycast.com",
  posthog: "posthog.com",
  huggingface: "huggingface.co",
  "hugging face": "huggingface.co",
  fly: "fly.io",
  "fly.io": "fly.io",
  cloudflare: "cloudflare.com",
  github: "github.com",
  gitlab: "gitlab.com",
  shopify: "shopify.com",
  spotify: "spotify.com",
  airbnb: "airbnb.com",
  uber: "uber.com",
  coinbase: "coinbase.com",
  robinhood: "robinhood.com",
  datadog: "datadoghq.com",
  plaid: "plaid.com",
  rippling: "rippling.com",
  ramp: "ramp.com",
  brex: "brex.com",
  gusto: "gusto.com",
  scale: "scale.com",
  "scale ai": "scale.com",
};

const ATS_SLUG_HOSTS = [
  "greenhouse.io",
  "lever.co",
  "ashbyhq.com",
  "workable.com",
  "breezy.hr",
  "recruitee.com",
];

const AGGREGATOR_HOSTS = [
  "remotive.com",
  "arbeitnow.com",
  "himalayas.app",
  "jobicy.com",
  "themuse.com",
  "linkedin.com",
  "indeed.com",
  "glassdoor.com",
  "wellfound.com",
  "ycombinator.com",
  "weworkremotely.com",
  "monster.com",
  "ziprecruiter.com",
  "google.com",
];

function stripCareerSubdomain(host: string): string {
  return host.replace(/^(www|careers|jobs|boards|job-boards|apply|join)\./i, "");
}

function isValidPublicDomain(domain: string): boolean {
  if (!domain || domain.includes("..")) return false;
  if (
    domain === "localhost" ||
    domain.endsWith(".example") ||
    domain.endsWith(".local") ||
    domain.endsWith(".invalid") ||
    domain.endsWith(".test")
  ) {
    return false;
  }
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(domain);
}

export function resolveCompanyDomain(
  company: string,
  jobUrl?: string | null
): string | null {
  const cleanName = company.trim().toLowerCase();
  if (!cleanName || cleanName.startsWith("seedco-")) {
    return null;
  }

  const mappedByName = KNOWN_COMPANY_DOMAINS[cleanName];
  if (mappedByName) {
    return mappedByName;
  }

  // If the company name itself looks like a domain (e.g. "Lemon.io", "Fly.io")
  if (/^[a-z0-9-]+\.[a-z]{2,10}$/i.test(cleanName) && isValidPublicDomain(cleanName)) {
    return cleanName;
  }

  if (jobUrl) {
    try {
      const parsed = new URL(jobUrl.trim());
      const host = parsed.hostname.toLowerCase();

      // 1. ATS URLs like boards.greenhouse.io/<slug>/...
      if (ATS_SLUG_HOSTS.some((ats) => host === ats || host.endsWith(`.${ats}`))) {
        const slug = parsed.pathname.split("/").filter(Boolean)[0]?.toLowerCase();
        if (slug) {
          if (KNOWN_COMPANY_DOMAINS[slug]) return KNOWN_COMPANY_DOMAINS[slug]!;
          const cleanSlug = slug.replace(/[^a-z0-9-]/g, "");
          if (cleanSlug.length >= 2) {
            return `${cleanSlug}.com`;
          }
        }
        return null;
      }

      // 2. Workday subdomains like <company>.wd5.myworkdayjobs.com
      const workdayMatch = host.match(/^([a-z0-9-]+)\.(?:wd\d+\.)?myworkdayjobs\.com$/i);
      if (workdayMatch?.[1]) {
        const slug = workdayMatch[1].toLowerCase();
        return KNOWN_COMPANY_DOMAINS[slug] ?? `${slug}.com`;
      }

      // 3. Skip generic job boards unless the company itself matches the host
      const rootHost = stripCareerSubdomain(host);
      const isAggregator = AGGREGATOR_HOSTS.some(
        (agg) => rootHost === agg || rootHost.endsWith(`.${agg}`)
      );
      if (!isAggregator && isValidPublicDomain(rootHost)) {
        return rootHost;
      }
    } catch {
      // Ignore malformed URLs
    }
  }

  return null;
}
