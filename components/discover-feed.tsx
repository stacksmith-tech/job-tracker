"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookmarkPlus,
  Building2,
  Check,
  ChevronDown,
  ExternalLink,
  Globe2,
  Layers,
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
import { postingUrl } from "@/lib/job-url";

const POPULAR_BOARDS = [
  "stripe",
  "discord",
  "figma",
  "linear",
  "databricks",
  "anthropic",
];

const PRESET_US_LOCATIONS: ReadonlyArray<{
  value: string;
  label: string;
  hint?: string;
}> = [
  { value: "", label: "All locations", hint: "Every feed" },
  { value: "United States", label: "United States", hint: "US & Remote" },
  { value: "Remote", label: "Remote", hint: "Work from anywhere" },
  { value: "San Francisco, CA", label: "San Francisco, CA", hint: "Bay Area" },
  { value: "San Jose, CA", label: "San Jose, CA", hint: "Silicon Valley" },
  { value: "Sacramento, CA", label: "Sacramento, CA" },
  { value: "Los Angeles, CA", label: "Los Angeles, CA", hint: "SoCal" },
  { value: "Seattle, WA", label: "Seattle, WA", hint: "Bellevue / Redmond" },
  { value: "New York, NY", label: "New York, NY", hint: "NYC Metro" },
  { value: "Austin, TX", label: "Austin, TX" },
  { value: "Boston, MA", label: "Boston, MA", hint: "Cambridge" },
  { value: "Chicago, IL", label: "Chicago, IL" },
  { value: "Denver, CO", label: "Denver, CO" },
  { value: "Washington, DC", label: "Washington, DC", hint: "DMV" },
  { value: "Atlanta, GA", label: "Atlanta, GA" },
];

const SOURCE_LABELS: Record<JobSource, string> = {
  himalayas: "Himalayas",
  jobicy: "Jobicy",
  remotive: "Remotive",
  jsearch: "JSearch",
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
  const [prevTrackedId, setPrevTrackedId] = useState(job.trackedApplicationId);
  if (prevTrackedId !== job.trackedApplicationId) {
    setPrevTrackedId(job.trackedApplicationId);
    setSavedId(job.trackedApplicationId);
  }
  const [savedStatus, setSavedStatus] = useState<"WISHLIST" | "APPLIED" | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const toast = useToast();
  const safePostingUrl = postingUrl(job.url);

  function handleSave(status: "WISHLIST" | "APPLIED", openPosting: boolean) {
    setError(null);
    if (openPosting && safePostingUrl) {
      window.open(safePostingUrl, "_blank", "noopener,noreferrer");
    }
    startTransition(async () => {
      const result = await saveDiscoveredJob({
        company: job.company,
        role: job.role,
        url: job.url,
        status,
        location: job.location || null,
        workMode: job.remote ? "REMOTE" : null,
        salaryRange: job.salary || null,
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
          <CompanyAvatar
            company={job.company}
            url={job.url}
            logoUrl={job.logoUrl}
          />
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
          {safePostingUrl ? (
            <a
              href={safePostingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              Posting
              <ExternalLink className="size-3.5" />
            </a>
          ) : null}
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
  initialLocation,
  initialBoard,
  initialRemoteOnly,
  initialSort,
  hasProfileCriteria,
  profileLocation,
  jsearchEnabled,
}: {
  jobs: ScoredJob[];
  watchedCompanies: WatchedCompanyItem[];
  initialQuery: string;
  initialSource: FeedSourceFilter;
  initialLocation: string;
  initialBoard: string;
  initialRemoteOnly: boolean;
  initialSort: "match" | "newest";
  hasProfileCriteria: boolean;
  profileLocation: string | null;
  jsearchEnabled: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [source, setSource] = useState<FeedSourceFilter>(initialSource);
  const [location, setLocation] = useState(initialLocation);
  const [customCityInput, setCustomCityInput] = useState("");
  const [board, setBoard] = useState(initialBoard);
  const [watchInput, setWatchInput] = useState("");
  const [watchError, setWatchError] = useState<string | null>(null);
  const [remoteOnly, setRemoteOnly] = useState(initialRemoteOnly);
  const [sort, setSort] = useState<"match" | "newest">(initialSort);
  const [openMenu, setOpenMenu] = useState<"source" | "location" | null>(null);
  const [isNavigating, startTransition] = useTransition();
  const [isWatchPending, startWatchTransition] = useTransition();

  // Keep filter controls synchronized when URL changes via browser Back/Forward.
  const [prevUrlState, setPrevUrlState] = useState({
    initialQuery,
    initialSource,
    initialLocation,
    initialBoard,
    initialRemoteOnly,
    initialSort,
  });
  if (
    prevUrlState.initialQuery !== initialQuery ||
    prevUrlState.initialSource !== initialSource ||
    prevUrlState.initialLocation !== initialLocation ||
    prevUrlState.initialBoard !== initialBoard ||
    prevUrlState.initialRemoteOnly !== initialRemoteOnly ||
    prevUrlState.initialSort !== initialSort
  ) {
    setPrevUrlState({
      initialQuery,
      initialSource,
      initialLocation,
      initialBoard,
      initialRemoteOnly,
      initialSort,
    });
    setQuery(initialQuery);
    setSource(initialSource);
    setLocation(initialLocation);
    setBoard(initialBoard);
    setRemoteOnly(initialRemoteOnly);
    setSort(initialSort);
  }

  const sourceMenuRef = useRef<HTMLDivElement | null>(null);
  const sourceTriggerRef = useRef<HTMLButtonElement | null>(null);
  const locationMenuRef = useRef<HTMLDivElement | null>(null);
  const locationTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        openMenu === "source" &&
        sourceMenuRef.current &&
        !sourceMenuRef.current.contains(target)
      ) {
        setOpenMenu(null);
      }
      if (
        openMenu === "location" &&
        locationMenuRef.current &&
        !locationMenuRef.current.contains(target)
      ) {
        setOpenMenu(null);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        const closing = openMenu;
        setOpenMenu(null);
        if (closing === "source") {
          sourceTriggerRef.current?.focus();
        } else if (closing === "location") {
          locationTriggerRef.current?.focus();
        }
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

  const watchedSlugs = new Set(watchedCompanies.map((c) => c.slug));

  const sourceOptions: Array<{
    key: FeedSourceFilter;
    label: string;
    subtitle: string;
  }> = [
    {
      key: "all",
      label: "All sources",
      subtitle: "US Tech Hubs, Jobicy, Himalayas & Remotive",
    },
    {
      key: "watchlist",
      label: `My Watchlist (${watchedCompanies.length})`,
      subtitle: "Your saved company job boards",
    },
    {
      key: "us-tech",
      label: "US Tech Hubs",
      subtitle: "Stripe, Cloudflare, Discord, Figma, Linear & more",
    },
    {
      key: "jobicy",
      label: "Jobicy (US Remote)",
      subtitle: "US-eligible English tech roles",
    },
    {
      key: "himalayas",
      label: "Himalayas",
      subtitle: "English remote roles with salary data",
    },
    {
      key: "remotive",
      label: "Remotive",
      subtitle: "Curated remote software engineering",
    },
    ...(jsearchEnabled
      ? [
          {
            key: "jsearch" as const,
            label: "Indeed · ZipRecruiter · LinkedIn",
            subtitle: "Live aggregator search via JSearch",
          },
        ]
      : []),
    {
      key: "board",
      label: "Single Company Board…",
      subtitle: "Lookup any Greenhouse, Lever, or Ashby slug",
    },
  ];

  const activeSourceLabel =
    sourceOptions.find((opt) => opt.key === source)?.label ?? "All sources";

  const cleanProfileLocation = profileLocation?.trim() ?? "";
  const profileMatchesPreset = PRESET_US_LOCATIONS.some(
    (loc) => loc.value.toLowerCase() === cleanProfileLocation.toLowerCase()
  );

  const activeLocationLabel = location.trim() || "All locations";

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
    location?: string;
    board?: string;
    remote?: boolean;
    sort?: "match" | "newest";
  }) {
    const nextQ = overrides?.q ?? query;
    const nextSource = overrides?.source ?? source;
    const nextLocation = overrides?.location ?? location;
    const nextBoard = overrides?.board ?? board;
    const nextRemote = overrides?.remote ?? remoteOnly;
    const nextSort = overrides?.sort ?? sort;

    const params = new URLSearchParams();
    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextSource !== "all") params.set("source", nextSource);
    if (nextLocation.trim()) params.set("location", nextLocation.trim());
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

  function selectLocation(nextLoc: string) {
    setLocation(nextLoc);
    setOpenMenu(null);
    navigateWith({ location: nextLoc });
  }

  const hasActiveFilters =
    Boolean(query.trim()) ||
    source !== "all" ||
    Boolean(location.trim()) ||
    remoteOnly;

  return (
    <div className="flex flex-col gap-5">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          navigateWith();
        }}
        className="flex flex-col gap-3 rounded-xl border bg-card p-3 shadow-xs sm:p-4"
      >
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          {/* Search input */}
          <div className="flex items-center gap-2 lg:min-w-0 lg:flex-1">
            <div className="relative min-w-0 flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Search jobs by role, skill, or company"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Role, skill, or company (e.g. React, Backend, Stripe)…"
                className="pl-8"
              />
            </div>
            <Button type="submit" size="sm" disabled={isNavigating}>
              {isNavigating ? "…" : "Search"}
            </Button>
          </div>

          {/* Source & City Dropdowns */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:items-center">
            {/* Source Dropdown */}
            <div ref={sourceMenuRef} className="relative">
              <button
                ref={sourceTriggerRef}
                type="button"
                aria-haspopup="listbox"
                aria-expanded={openMenu === "source"}
                aria-controls="discover-source-menu"
                onClick={() =>
                  setOpenMenu((prev) => (prev === "source" ? null : "source"))
                }
                className="flex h-8 w-full items-center justify-between gap-2 rounded-lg border bg-background px-2.5 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-w-44"
              >
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                  <Layers
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-muted-foreground"
                  />
                  <span className="truncate">{activeSourceLabel}</span>
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={`size-3.5 shrink-0 text-muted-foreground transition-transform ${
                    openMenu === "source" ? "rotate-180" : ""
                  }`}
                />
              </button>

              {openMenu === "source" ? (
                <div
                  id="discover-source-menu"
                  className="animate-in fade-in duration-150 absolute left-0 z-30 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg"
                >
                  <div className="px-2 py-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                    Job Feeds
                  </div>
                  <div
                    role="listbox"
                    aria-label="Job source"
                    className="flex flex-col gap-0.5"
                  >
                    {sourceOptions.map((opt) => {
                      const active = source === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            setSource(opt.key);
                            setOpenMenu(null);
                            if (opt.key !== "board" || board.trim()) {
                              navigateWith({ source: opt.key });
                            }
                          }}
                          className={`flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            active
                              ? "bg-primary/10 text-foreground"
                              : "hover:bg-muted"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium">{opt.label}</div>
                            <div className="truncate text-[11px] text-muted-foreground">
                              {opt.subtitle}
                            </div>
                          </div>
                          {active ? (
                            <Check className="mt-0.5 size-3.5 shrink-0 text-primary" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                  {!jsearchEnabled ? (
                    <div className="mt-1.5 rounded-lg border border-dashed bg-muted/40 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
                      <strong className="font-medium text-foreground">
                        Indeed &amp; ZipRecruiter:
                      </strong>{" "}
                      Paste any job link in{" "}
                      <Link
                        href="/applications/new"
                        className="underline underline-offset-2 hover:text-foreground"
                      >
                        Add application
                      </Link>{" "}
                      to auto-import, or set{" "}
                      <code className="rounded bg-muted px-1">JSEARCH_API_KEY</code>{" "}
                      for live search.
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* City / Location Dropdown */}
            <div ref={locationMenuRef} className="relative">
              <button
                ref={locationTriggerRef}
                type="button"
                aria-haspopup="dialog"
                aria-expanded={openMenu === "location"}
                aria-controls="discover-location-menu"
                onClick={() =>
                  setOpenMenu((prev) =>
                    prev === "location" ? null : "location"
                  )
                }
                className="flex h-8 w-full items-center justify-between gap-2 rounded-lg border bg-background px-2.5 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-w-44"
              >
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                  {location.toLowerCase() === "remote" ? (
                    <Globe2
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-emerald-600"
                    />
                  ) : (
                    <MapPin
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-muted-foreground"
                    />
                  )}
                  <span className="truncate">{activeLocationLabel}</span>
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={`size-3.5 shrink-0 text-muted-foreground transition-transform ${
                    openMenu === "location" ? "rotate-180" : ""
                  }`}
                />
              </button>

              {openMenu === "location" ? (
                <div
                  id="discover-location-menu"
                  role="dialog"
                  aria-label="Filter by city or location"
                  className="animate-in fade-in duration-150 absolute right-0 z-30 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-xl border bg-popover p-2 text-popover-foreground shadow-lg sm:left-0 sm:right-auto lg:right-0 lg:left-auto"
                >
                  {/* Custom city input */}
                  <div className="mb-1.5 flex items-center gap-1.5 border-b pb-2">
                    <Input
                      aria-label="Custom city or state"
                      value={customCityInput}
                      onChange={(event) => setCustomCityInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          const trimmed = customCityInput.trim();
                          if (trimmed) {
                            setCustomCityInput("");
                            selectLocation(trimmed);
                          }
                        }
                      }}
                      placeholder="Type any city or state…"
                      className="h-7 text-xs"
                    />
                    <Button
                      type="button"
                      size="xs"
                      variant="secondary"
                      disabled={!customCityInput.trim()}
                      onClick={() => {
                        const trimmed = customCityInput.trim();
                        if (!trimmed) return;
                        setCustomCityInput("");
                        selectLocation(trimmed);
                      }}
                    >
                      Apply
                    </Button>
                  </div>

                  <div
                    role="listbox"
                    aria-label="Preset locations"
                    className="max-h-64 overflow-y-auto pr-0.5"
                  >
                    {cleanProfileLocation && !profileMatchesPreset ? (
                      <button
                        type="button"
                        role="option"
                        aria-selected={
                          location.toLowerCase() ===
                          cleanProfileLocation.toLowerCase()
                        }
                        onClick={() => selectLocation(cleanProfileLocation)}
                        className={`mb-1 flex w-full items-center justify-between gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-left text-xs font-medium text-foreground transition-colors hover:bg-emerald-500/15`}
                      >
                        <span className="truncate">
                          My Profile: {cleanProfileLocation}
                        </span>
                        {location.toLowerCase() ===
                        cleanProfileLocation.toLowerCase() ? (
                          <Check className="size-3.5 shrink-0 text-emerald-600" />
                        ) : null}
                      </button>
                    ) : null}

                    {PRESET_US_LOCATIONS.map((preset) => {
                      const active =
                        location.trim().toLowerCase() ===
                        preset.value.toLowerCase();
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => selectLocation(preset.value)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                            active
                              ? "bg-primary/10 font-medium text-foreground"
                              : "hover:bg-muted"
                          }`}
                        >
                          <span className="truncate">{preset.label}</span>
                          <span className="inline-flex shrink-0 items-center gap-1.5">
                            {preset.hint ? (
                              <span className="text-[10px] text-muted-foreground">
                                {preset.hint}
                              </span>
                            ) : null}
                            {active ? (
                              <Check className="size-3.5 text-primary" />
                            ) : null}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {source === "watchlist" ? (
          <div className="flex flex-col gap-2.5 rounded-lg border bg-muted/30 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                aria-label="Company slug to watch"
                value={watchInput}
                onChange={(event) => setWatchInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    if (watchInput.trim() && !isWatchPending) {
                      handleAddWatch(watchInput);
                    }
                  }
                }}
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
                aria-label="Company job board slug"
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
          <div className="flex flex-wrap items-center gap-3">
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

            {location.trim() ? (
              <span className="inline-flex items-center gap-1 rounded-full border bg-muted/50 py-0.5 pr-1 pl-2 text-[11px] font-medium">
                <MapPin className="size-3 text-muted-foreground" />
                {location}
                <button
                  type="button"
                  aria-label="Clear location filter"
                  onClick={() => selectLocation("")}
                  className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3" />
                </button>
              </span>
            ) : null}

            {hasActiveFilters ? (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setSource("all");
                  setLocation("");
                  setRemoteOnly(false);
                  navigateWith({
                    q: "",
                    source: "all",
                    location: "",
                    remote: false,
                  });
                }}
                className="text-muted-foreground underline underline-offset-2 hover:text-foreground"
              >
                Reset filters
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Sort by:</span>
            <button
              type="button"
              aria-pressed={sort === "match"}
              onClick={() => {
                setSort("match");
                navigateWith({ sort: "match" });
              }}
              className={`rounded-md px-2 py-1 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                sort === "match"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              Best match
            </button>
            <button
              type="button"
              aria-pressed={sort === "newest"}
              onClick={() => {
                setSort("newest");
                navigateWith({ sort: "newest" });
              }}
              className={`rounded-md px-2 py-1 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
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

      <div
        aria-live="polite"
        className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground"
      >
        <span>
          Showing <strong className="text-foreground">{jobs.length}</strong>{" "}
          {jobs.length === 1 ? "matching role" : "matching roles"}
          {location.trim() ? (
            <>
              {" "}
              in <strong className="text-foreground">{location}</strong>
            </>
          ) : null}
        </span>
        {isNavigating ? (
          <span className="text-xs text-muted-foreground">
            Updating results…
          </span>
        ) : null}
      </div>

      {jobs.length === 0 ? (
        <div
          aria-busy={isNavigating}
          className={`flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed py-14 text-center transition-opacity ${
            isNavigating ? "opacity-60" : ""
          }`}
        >
          <p className="font-medium">No matching jobs found</p>
          <p className="max-w-md text-sm text-muted-foreground">
            {location.trim() && remoteOnly
              ? `You have both "${location}" and "Remote only" enabled. Try turning off Remote only for hybrid/on-site roles in ${location}, or switch location to All locations.`
              : "Try broadening your city filter, switching source to All sources, or clearing your search keywords."}
          </p>
        </div>
      ) : (
        <div
          aria-busy={isNavigating}
          className={`flex flex-col gap-3 transition-opacity ${
            isNavigating ? "pointer-events-none opacity-60" : ""
          }`}
        >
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
