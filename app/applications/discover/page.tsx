import Link from "next/link";
import { Sparkles } from "lucide-react";
import { DatabaseUnavailable } from "@/components/database-unavailable";
import { DiscoverFeed } from "@/components/discover-feed";
import { PageShell } from "@/components/page-shell";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { requireUserId } from "@/lib/current-user";
import { runDb } from "@/lib/db";
import {
  fetchJobFeeds,
  isJSearchConfigured,
  type FeedSourceFilter,
} from "@/lib/job-feeds";
import { cleanSkillLabel, rankDiscoveredJobs } from "@/lib/job-matcher";

export const dynamic = "force-dynamic";

function parseSource(raw: string | undefined): FeedSourceFilter {
  if (
    raw === "watchlist" ||
    raw === "us-tech" ||
    raw === "jobicy" ||
    raw === "himalayas" ||
    raw === "remotive" ||
    raw === "jsearch" ||
    raw === "board"
  ) {
    return raw;
  }
  return "all";
}

export default async function DiscoverJobsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    source?: string;
    location?: string;
    board?: string;
    remote?: string;
    sort?: string;
  }>;
}) {
  const userId = await requireUserId();
  const params = await searchParams;

  const query = params.q?.trim() ?? "";
  const source = parseSource(params.source);
  const location = params.location?.trim() ?? "";
  const board = params.board?.trim() ?? "";
  const remoteOnly = params.remote === "1";
  const sort = params.sort === "newest" ? "newest" : "match";

  const loaded = await runDb((db) =>
    Promise.all([
      db.profile.findUnique({
        where: { userId },
        select: {
          headline: true,
          skills: true,
          location: true,
        },
      }),
      db.application.findMany({
        where: { userId, archivedAt: null },
        select: { id: true, company: true, role: true, url: true },
      }),
      db.watchedCompany.findMany({
        where: { userId },
        orderBy: { createdAt: "asc" },
        select: { id: true, slug: true, label: true, ats: true },
      }),
    ])
  );

  if (!loaded.ok) {
    return <DatabaseUnavailable />;
  }

  const [profile, trackedApplications, watchedCompanies] = loaded.data;
  const feed = await fetchJobFeeds({
    source,
    query,
    location,
    boardSlug: board,
    watchedCompanies,
    remoteOnly,
  });
  const profileSkills = Array.from(
    new Set((profile?.skills ?? []).map(cleanSkillLabel).filter(Boolean))
  );
  const hasProfileCriteria =
    profileSkills.length > 0 || Boolean(profile?.headline?.trim());

  const rankedJobs = rankDiscoveredJobs(
    feed.jobs,
    profile,
    trackedApplications,
    { sort }
  );

  return (
    <PageShell>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Discover Jobs
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            US &amp; remote English roles ranked against your resume skills —
            1-click save or log.
          </p>
        </div>
        <Link
          href="/settings/profile"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {hasProfileCriteria ? "Edit skills" : "Set up Profile"}
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 px-3 py-2.5 text-xs sm:px-4 sm:py-3 sm:text-sm">
        {hasProfileCriteria ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Sparkles className="size-3.5 text-emerald-600" />
              Matching:
            </span>
            {profile?.headline ? (
              <Badge variant="secondary">{profile.headline}</Badge>
            ) : null}
            {profile?.location ? (
              <Badge variant="outline">{profile.location}</Badge>
            ) : null}
            {profileSkills.slice(0, 10).map((skill, idx) => (
              <Badge
                key={skill}
                variant="outline"
                className={idx >= 4 ? "hidden sm:inline-flex" : undefined}
              >
                {skill}
              </Badge>
            ))}
            {profileSkills.length > 4 ? (
              <span className="text-xs text-muted-foreground sm:hidden">
                +{profileSkills.length - 4} more
              </span>
            ) : null}
            {profileSkills.length > 10 ? (
              <span className="hidden text-xs text-muted-foreground sm:inline">
                +{profileSkills.length - 10} more
              </span>
            ) : null}
          </div>
        ) : (
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground">
              Add skills in your Profile (or parse your resume) to automatically
              score and rank jobs for you.
            </p>
            <Link
              href="/settings/profile"
              className={buttonVariants({ size: "sm" })}
            >
              Set up Profile
            </Link>
          </div>
        )}
      </div>

      {feed.warnings.length > 0 ? (
        <div
          role="status"
          className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-sm text-amber-950 dark:text-amber-200"
        >
          {feed.warnings.join(" ")}
        </div>
      ) : null}

      <DiscoverFeed
        jobs={rankedJobs}
        watchedCompanies={watchedCompanies}
        initialQuery={query}
        initialSource={source}
        initialLocation={location}
        initialBoard={board}
        initialRemoteOnly={remoteOnly}
        initialSort={sort}
        hasProfileCriteria={hasProfileCriteria}
        profileLocation={profile?.location ?? null}
        jsearchEnabled={isJSearchConfigured()}
      />
    </PageShell>
  );
}
