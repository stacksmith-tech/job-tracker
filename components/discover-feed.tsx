"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookmarkPlus,
  Building2,
  Check,
  ExternalLink,
  MapPin,
  Plus,
  Search,
  Send,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { saveDiscoveredJob } from "@/app/actions/discover";
import {
  addWatchedCompany,
  removeWatchedCompany,
} from "@/app/actions/watchlist";
import { CompanyAvatar } from "@/components/company-avatar";
import { useToast } from "@/components/toast-provider";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FeedSourceFilter } from "@/lib/job-feeds";
import type { JobSource, ScoredJob } from "@/lib/job-matcher";

const POPULAR_BOARDS = ["stripe", "discord", "figma", "linear", "databricks", "anthropic"];

const SOURCE_LABELS: Record<JobSource, string> = {
  remotive: "Remotive",
  arbeitnow: "Arbeitnow",
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
};

function formatAge(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const days = Math.max(
    0,
    Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60 * 24))
  );
  if (days === 0) return "Today";
  if (days === 1) return "1d ago";
  if (days < 30) return `${days}d ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function matchBadgeClass(score: number): string {
  if (score >= 70) {
    return "border-emerald-500/35 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300";
  }
  if (score >= 40) {
    return "border-sky-500/35 bg-sky-500/15 text-sky-800 dark:text-sky-300";
  }
  return "border-border bg-muted text-muted-foreground";
}

function JobResultCard({
  job,
  hasProfileCriteria,
}: {
  job: ScoredJob;
  hasProfileCriteria: boolean;
}) {
  const [savedId, setSavedId] = useState<string | null>(job.trackedApplicationId);
  const [savedStatus, setSavedStatus] = useState<"WISHLIST" | "APPLIED" | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const toast = useToast();

  function handleSave(status: "WISHLIST" | "APPLIED", openPosting: boolean) {
    setError(null);
    if (openPosting && job.url) {
      window.open(job.url, "_blank", "noopener,noreferrer");
    }
    startTransition(async () => {
      const result = await saveDiscoveredJob({
        company: job.company,
        role: job.role,
        url: job.url,
        status,
        note:
          job.matchedSkills.length > 0
            ? `Discovered via ${SOURCE_LABELS[job.source]} (${job.matchScore}% match: ${job.matchedSkills.join(", ")})`
            : `Discovered via ${SOURCE_LABELS[job.source]}`,
      });
      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      setSavedId(result.id);
      setSavedStatus(status);
      toast.success(
        result.alreadyExists
          ? `${job.company} is already in your tracker`
          : status === "APPLIED"
            ? `Logged ${job.company} as Applied`
            : `Saved ${job.company} to Wishlist`
      );
    });
  }

  const age = formatAge(job.publishedAt);
  const matchedLower = new Set(job.matchedSkills.map((s) => s.toLowerCase()));
  const extraTags = job.tags
    .filter((tag) => !matchedLower.has(tag.toLowerCase()))
    .slice(0, 4);

  return (
    <article className="animate-card-enter flex flex-col gap-2.5 rounded-xl border bg-card p-3 shadow-xs transition-all hover:border-foreground/20 hover:shadow-sm sm:gap-3 sm:p-4">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <CompanyAvatar company={job.company} url={job.url} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold tracking-tight">
                {job.role}
              </h3>
              {hasProfileCriteria ? (
                <Badge
                  variant="outline"
                  className={matchBadgeClass(job.matchScore)}
                >
                  <Sparkles className="mr-1 size-3" />
                  {job.matchScore}% match
                </Badge>
              ) : null}
              <Badge variant="outline">{SOURCE_LABELS[job.source]}</Badge>
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1 font-medium text-foreground">
                <Building2 className="size-3.5 text-muted-foreground" />
                {job.company}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" />
                {job.location}
              </span>
              {job.salary ? (
                <span className="font-medium text-foreground">{job.salary}</span>
              ) : null}
              {age ? <span>{age}</span> : null}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {savedId ? (
            <Link
              href={`/applications/${savedId}`}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              <Check className="size-3.5" />
              {savedStatus === "APPLIED" ? "Logged Applied" : "In tracker"}
            </Link>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isPending}
                onClick={() => handleSave("WISHLIST", false)}
              >
                <BookmarkPlus className="size-3.5" />
                {isPending ? "Saving…" : "Save to Wishlist"}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isPending}
                onClick={() => handleSave("APPLIED", true)}
              >
                <Send className="size-3.5" />
                Apply &amp; Log
              </Button>
            </>
          )}
          <a
            href={job.url}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            Posting
            <ExternalLink className="size-3.5" />
          </a>
        </div>
      </div>

      {job.snippet ? (
        <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground sm:line-clamp-none sm:text-sm">
          {job.snippet}
        </p>
      ) : null}

      {job.matchedSkills.length > 0 || extraTags.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {job.matchedSkills.map((skill) => (
            <Badge
              key={skill}
              variant="outline"
              className="border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
            >
              {skill}
            </Badge>
          ))}
          {extraTags.map((tag) => (
            <Badge key={tag} variant="secondary">
              {tag}
            </Badge>
          ))}
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </article>
  );
}

export type WatchedCompanyItem = {
  id: string;
  slug: string;
  label: string;
  ats: string | null;
};

export function DiscoverFeed({
  jobs,
  watchedCompanies,
  initialQuery,
  initialSource,
  initialBoard,
  initialRemoteOnly,
  initialSort,
  hasProfileCriteria,
}: {
  jobs: ScoredJob[];
  watchedCompanies: WatchedCompanyItem[];
  initialQuery: string;
  initialSource: FeedSourceFilter;
  initialBoard: string;
  initialRemoteOnly: boolean;
  initialSort: "match" | "newest";
  hasProfileCriteria: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [source, setSource] = useState<FeedSourceFilter>(initialSource);
  const [board, setBoard] = useState(initialBoard);
  const [watchInput, setWatchInput] = useState("");
  const [watchError, setWatchError] = useState<string | null>(null);
  const [remoteOnly, setRemoteOnly] = useState(initialRemoteOnly);
  const [sort, setSort] = useState<"match" | "newest">(initialSort);
  const [isNavigating, startTransition] = useTransition();
  const [isWatchPending, startWatchTransition] = useTransition();

  const watchedSlugs = new Set(watchedCompanies.map((c) => c.slug));

  function handleAddWatch(slugToWatch: string) {
    setWatchError(null);
    startWatchTransition(async () => {
      const result = await addWatchedCompany(slugToWatch);
      if (!result.ok) {
        setWatchError(result.error);
        return;
      }
      setWatchInput("");
      router.refresh();
    });
  }

  function handleRemoveWatch(id: string) {
    setWatchError(null);
    startWatchTransition(async () => {
      await removeWatchedCompany(id);
      router.refresh();
    });
  }

  function navigateWith(overrides?: {
    q?: string;
    source?: FeedSourceFilter;
    board?: string;
    remote?: boolean;
    sort?: "match" | "newest";
  }) {
    const nextQ = overrides?.q ?? query;
    const nextSource = overrides?.source ?? source;
    const nextBoard = overrides?.board ?? board;
    const nextRemote = overrides?.remote ?? remoteOnly;
    const nextSort = overrides?.sort ?? sort;

    const params = new URLSearchParams();
    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextSource !== "all") params.set("source", nextSource);
    if (nextSource === "board" && nextBoard.trim()) {
      params.set("board", nextBoard.trim());
    }
    if (nextRemote) params.set("remote", "1");
    if (nextSort !== "match") params.set("sort", nextSort);

    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `/applications/discover?${qs}` : "/applications/discover");
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          navigateWith();
        }}
        className="flex flex-col gap-3 rounded-xl border bg-card p-3 shadow-xs sm:p-4"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="flex items-center gap-2 sm:min-w-0 sm:flex-1">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Role, tech, or company…"
                className="pl-8"
              />
            </div>
            <Button type="submit" size="sm" disabled={isNavigating}>
              {isNavigating ? "…" : "Search"}
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg border bg-muted/40 p-1">
            {(
              [
                ["all", "All"],
                ["watchlist", `Watchlist (${watchedCompanies.length})`],
                ["remotive", "Remotive"],
                ["arbeitnow", "Arbeitnow"],
                ["board", "Board"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setSource(key);
                  if (key !== "board" || board.trim()) {
                    navigateWith({ source: key });
                  }
                }}
                className={`rounded-md px-2 py-1 text-xs font-medium transition-colors sm:px-2.5 ${
                  source === key
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {source === "watchlist" ? (
          <div className="flex flex-col gap-2.5 rounded-lg border bg-muted/30 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={watchInput}
                onChange={(event) => setWatchInput(event.target.value)}
                placeholder="Add company slug to watch (e.g. stripe, figma, linear)…"
                className="max-w-sm bg-background"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isWatchPending || !watchInput.trim()}
                onClick={() => handleAddWatch(watchInput)}
              >
                <Plus className="size-3.5" />
                {isWatchPending ? "Checking board…" : "Watch company"}
              </Button>
            </div>

            {watchError ? (
              <p role="alert" className="text-xs text-destructive">
                {watchError}
              </p>
            ) : null}

            {watchedCompanies.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {watchedCompanies.map((company) => (
                  <span
                    key={company.id}
                    className="inline-flex items-center gap-1.5 rounded-full border bg-background py-1 pr-1.5 pl-2.5 text-xs font-medium"
                  >
                    <Star className="size-3 text-amber-500" />
                    <span>{company.label}</span>
                    {company.ats ? (
                      <span className="text-[10px] uppercase text-muted-foreground">
                        {company.ats}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      aria-label={`Remove ${company.label}`}
                      disabled={isWatchPending}
                      onClick={() => handleRemoveWatch(company.id)}
                      className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span>No watched companies yet. Quick-add:</span>
                {POPULAR_BOARDS.map((slug) => (
                  <button
                    key={slug}
                    type="button"
                    disabled={isWatchPending}
                    onClick={() => handleAddWatch(slug)}
                    className="rounded-md border bg-background px-2 py-0.5 font-medium text-foreground hover:bg-muted"
                  >
                    + {slug}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {source === "board" ? (
          <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={board}
                onChange={(event) => setBoard(event.target.value)}
                placeholder="Greenhouse / Lever / Ashby slug (e.g. stripe, figma, discord)"
                className="max-w-sm bg-background"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isNavigating || !board.trim()}
                onClick={() => navigateWith({ source: "board", board })}
              >
                Load board
              </Button>
              {board.trim() ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={
                    isWatchPending ||
                    watchedSlugs.has(board.trim().toLowerCase())
                  }
                  onClick={() => handleAddWatch(board)}
                >
                  <Star className="size-3.5" />
                  {watchedSlugs.has(board.trim().toLowerCase())
                    ? "Watching"
                    : "Watch board"}
                </Button>
              ) : null}
            </div>
            {watchError ? (
              <p role="alert" className="text-xs text-destructive">
                {watchError}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <span>Try:</span>
              {POPULAR_BOARDS.map((slug) => (
                <button
                  key={slug}
                  type="button"
                  onClick={() => {
                    setBoard(slug);
                    navigateWith({ source: "board", board: slug });
                  }}
                  className="rounded-md border bg-background px-2 py-0.5 font-medium text-foreground hover:bg-muted"
                >
                  {slug}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-2.5 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={remoteOnly}
              onChange={(event) => {
                const checked = event.target.checked;
                setRemoteOnly(checked);
                navigateWith({ remote: checked });
              }}
            />
            Remote only
          </label>

          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Sort by:</span>
            <button
              type="button"
              onClick={() => {
                setSort("match");
                navigateWith({ sort: "match" });
              }}
              className={`rounded-md px-2 py-1 font-medium ${
                sort === "match"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              Best match
            </button>
            <button
              type="button"
              onClick={() => {
                setSort("newest");
                navigateWith({ sort: "newest" });
              }}
              className={`rounded-md px-2 py-1 font-medium ${
                sort === "newest"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              Newest
            </button>
          </div>
        </div>
      </form>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          Showing <strong className="text-foreground">{jobs.length}</strong>{" "}
          {jobs.length === 1 ? "matching role" : "matching roles"}
        </span>
      </div>

      {jobs.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed py-14 text-center">
          <p className="font-medium">No matching jobs found</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Try clearing your search filter, turning off Remote only, or
            switching to a company board like stripe, figma, or discord.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {jobs.map((job) => (
            <JobResultCard
              key={job.externalId}
              job={job}
              hasProfileCriteria={hasProfileCriteria}
            />
          ))}
        </div>
      )}
    </div>
  );
}
