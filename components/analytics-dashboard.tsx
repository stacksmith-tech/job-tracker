"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BarChart3,
  Briefcase,
  Building2,
  Clock,
  Compass,
  FileText,
  Ghost,
  Globe,
  HelpCircle,
  MapPin,
  Plus,
  TrendingUp,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type {
  FunnelStageKey,
  PipelineAnalytics,
  WorkModeKey,
} from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { WORK_MODE_META } from "@/lib/work-mode-meta";

type StageStyle = {
  bar: string;
  dot: string;
  badgeBg: string;
  ring: string;
  description: string;
};

const FUNNEL_STAGE_STYLES: Record<FunnelStageKey | "REJECTED", StageStyle> = {
  WISHLIST: {
    bar: "bg-zinc-500 dark:bg-zinc-400",
    dot: "bg-zinc-500 dark:bg-zinc-400",
    badgeBg:
      "border-zinc-500/25 bg-zinc-500/10 text-zinc-700 dark:text-zinc-300",
    ring: "ring-zinc-500/40",
    description: "Roles saved for research or upcoming applications.",
  },
  APPLIED: {
    bar: "bg-sky-500 dark:bg-sky-400",
    dot: "bg-sky-500 dark:bg-sky-400",
    badgeBg: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
    ring: "ring-sky-500/40",
    description: "Total submitted applications across active stages.",
  },
  INTERVIEW: {
    bar: "bg-amber-500 dark:bg-amber-400",
    dot: "bg-amber-500 dark:bg-amber-400",
    badgeBg:
      "border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-300",
    ring: "ring-amber-500/40",
    description: "Submitted roles that converted to an interview or offer.",
  },
  OFFER: {
    bar: "bg-emerald-500 dark:bg-emerald-400",
    dot: "bg-emerald-500 dark:bg-emerald-400",
    badgeBg:
      "border-emerald-500/25 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
    ring: "ring-emerald-500/40",
    description: "Roles that reached an offer.",
  },
  REJECTED: {
    bar: "bg-rose-500 dark:bg-rose-400",
    dot: "bg-rose-500 dark:bg-rose-400",
    badgeBg:
      "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    ring: "ring-rose-500/40",
    description: "Closed roles counted toward your overall response rate.",
  },
};

const WORK_MODE_ICONS: Record<WorkModeKey, LucideIcon> = {
  REMOTE: Globe,
  HYBRID: Building2,
  ONSITE: MapPin,
  UNSPECIFIED: HelpCircle,
};

function formatPct(value: number | null): string {
  return value === null ? "—" : `${value}%`;
}

export function AnalyticsDashboard({
  analytics,
}: {
  analytics: PipelineAnalytics;
}) {
  const {
    kpis,
    funnel,
    rejectedStage,
    weeklyTrend,
    weeklyMaxCount,
    weeklyTotalCount,
    workModes,
    resumePerformance,
  } = analytics;

  const [selectedStage, setSelectedStage] = useState<
    FunnelStageKey | "REJECTED" | null
  >(null);
  const [activeWeekIso, setActiveWeekIso] = useState<string | null>(null);

  if (kpis.totalActive === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
          <span className="flex size-11 items-center justify-center rounded-2xl border bg-muted/60 text-muted-foreground">
            <BarChart3 className="size-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h2 className="text-base font-semibold tracking-tight">
              No pipeline data yet
            </h2>
            <p className="max-w-md text-sm text-muted-foreground">
              Add your first applications or save roles from Discover to unlock
              conversion funnel rates, weekly velocity trends, and resume
              version insights.
            </p>
          </div>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
            <Link href="/applications/new" className={buttonVariants({ size: "sm" })}>
              <Plus className="size-3.5" />
              Add application
            </Link>
            <Link
              href="/applications/discover"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <Compass className="size-3.5" />
              Discover roles
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  const activeWeekPoint =
    weeklyTrend.find((w) => w.weekStartIso === activeWeekIso) ?? null;

  const selectedStageDetail = (() => {
    if (!selectedStage) return null;
    if (selectedStage === "REJECTED") {
      return {
        label: rejectedStage.label,
        count: rejectedStage.count,
        currentCount: rejectedStage.count,
        pctOfApplied: rejectedStage.pctOfApplied,
        style: FUNNEL_STAGE_STYLES.REJECTED,
      };
    }
    const found = funnel.find((s) => s.stage === selectedStage);
    if (!found) return null;
    return {
      label: found.label,
      count: found.count,
      currentCount: found.currentCount,
      pctOfApplied: found.pctOfApplied,
      style: FUNNEL_STAGE_STYLES[found.stage],
    };
  })();

  const chartCeiling = Math.max(weeklyMaxCount, 1);
  const chartMidLabel = chartCeiling > 1 ? Math.ceil(chartCeiling / 2) : null;

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      {/* Top 4 KPI Cards */}
      <section
        aria-label="Key pipeline metrics"
        className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4"
      >
        <Card size="sm">
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center justify-between text-xs">
              <span>Active roles</span>
              <Briefcase
                className="size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
            </CardDescription>
            <CardTitle className="text-xl font-semibold tabular-nums sm:text-2xl">
              {kpis.totalActive}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground sm:text-xs">
            {kpis.appliedOrBeyond} applied
            {kpis.responseRatePct !== null
              ? ` · ${kpis.responseRatePct}% response`
              : " · ready to submit"}
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center justify-between text-xs">
              <span>Interview rate</span>
              <TrendingUp
                className="size-3.5 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
            </CardDescription>
            <CardTitle className="text-xl font-semibold tabular-nums sm:text-2xl">
              {formatPct(kpis.interviewRatePct)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground sm:text-xs">
            {kpis.appliedOrBeyond > 0
              ? `${kpis.interviewOrBeyond} of ${kpis.appliedOrBeyond} applied`
              : "Apply to track conversion"}
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center justify-between text-xs">
              <span>Offer rate</span>
              <Trophy
                className="size-3.5 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
            </CardDescription>
            <CardTitle className="text-xl font-semibold tabular-nums sm:text-2xl">
              {formatPct(kpis.offerRatePct)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground sm:text-xs">
            {kpis.interviewOrBeyond > 0
              ? `${kpis.offerCount} ${kpis.offerCount === 1 ? "offer" : "offers"} from ${kpis.interviewOrBeyond} ${kpis.interviewOrBeyond === 1 ? "interview" : "interviews"}`
              : "No interviews reached yet"}
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center justify-between text-xs">
              <span>Ghost rate</span>
              <Ghost
                className="size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
            </CardDescription>
            <CardTitle className="flex items-baseline gap-2 text-xl font-semibold tabular-nums sm:text-2xl">
              <span>{formatPct(kpis.ghostRatePct)}</span>
              {kpis.avgDaysToInterview !== null ? (
                <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                  <Clock className="size-3" aria-hidden="true" />
                  {kpis.avgDaysToInterview}d avg
                </span>
              ) : null}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground sm:text-xs">
            {kpis.ghostCount > 0
              ? `${kpis.ghostCount} silent 14d+`
              : "No silent roles 14d+"}
            {kpis.avgDaysToInterview !== null
              ? ` · ${kpis.avgDaysToInterview}d to interview`
              : " · log interview dates"}
          </CardContent>
        </Card>
      </section>

      {/* Conversion Funnel */}
      <Card>
        <CardHeader className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>Conversion funnel</CardTitle>
            <CardDescription>
              Progression from saved roles to offers, with percentages relative
              to submitted applications. Click a stage to inspect details.
            </CardDescription>
          </div>
          {kpis.responseRatePct !== null ? (
            <Badge variant="outline" className="w-fit tabular-nums">
              {kpis.responseRatePct}% overall response rate
            </Badge>
          ) : null}
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div
            role="group"
            aria-label="Conversion funnel stages"
            className="flex flex-col gap-2"
          >
            {funnel.map((stage) => {
              const style = FUNNEL_STAGE_STYLES[stage.stage];
              const isSelected = selectedStage === stage.stage;
              const widthPct =
                stage.count > 0 ? Math.max(stage.barWidthPct, 4) : 0;

              return (
                <div
                  key={stage.stage}
                  className="flex items-center gap-1.5"
                >
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() =>
                      setSelectedStage((prev) =>
                        prev === stage.stage ? null : stage.stage
                      )
                    }
                    className={cn(
                      "group flex min-w-0 flex-1 flex-col gap-1.5 rounded-lg border border-transparent px-2.5 py-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isSelected &&
                        cn("border-border bg-muted/60 ring-1", style.ring)
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                      <span className="inline-flex items-center gap-2 font-medium">
                        <span
                          className={cn(
                            "size-2.5 shrink-0 rounded-full",
                            style.dot
                          )}
                          aria-hidden="true"
                        />
                        <span>{stage.label}</span>
                        {stage.stage === "APPLIED" &&
                        stage.currentCount !== stage.count ? (
                          <span className="hidden text-xs font-normal text-muted-foreground sm:inline">
                            ({stage.currentCount} awaiting)
                          </span>
                        ) : null}
                        {stage.stage === "INTERVIEW" &&
                        stage.currentCount !== stage.count ? (
                          <span className="hidden text-xs font-normal text-muted-foreground sm:inline">
                            ({stage.currentCount} active)
                          </span>
                        ) : null}
                      </span>
                      <span className="inline-flex items-center gap-2 tabular-nums">
                        <span className="font-semibold">{stage.count}</span>
                        <span className="w-12 text-right text-xs text-muted-foreground">
                          {stage.stage === "WISHLIST"
                            ? kpis.totalActive > 0
                              ? `${Math.round((stage.count / kpis.totalActive) * 100)}%`
                              : "0%"
                            : formatPct(stage.pctOfApplied)}
                        </span>
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        style={{ width: `${widthPct}%` }}
                        className={cn(
                          "h-full rounded-full transition-all duration-500",
                          style.bar
                        )}
                      />
                    </div>
                  </button>
                  <Link
                    href={`/applications?status=${stage.stage}`}
                    aria-label={`View ${stage.label} applications`}
                    title={`Filter list by ${stage.label}`}
                    className={cn(
                      buttonVariants({ variant: "ghost", size: "icon-sm" }),
                      "shrink-0 text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>
              );
            })}
          </div>

          {/* Rejected alongside */}
          <div className="border-t pt-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-pressed={selectedStage === "REJECTED"}
                onClick={() =>
                  setSelectedStage((prev) =>
                    prev === "REJECTED" ? null : "REJECTED"
                  )
                }
                className={cn(
                  "flex min-w-0 flex-1 flex-col gap-1.5 rounded-lg border border-transparent px-2.5 py-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selectedStage === "REJECTED" &&
                    cn(
                      "border-border bg-muted/60 ring-1",
                      FUNNEL_STAGE_STYLES.REJECTED.ring
                    )
                )}
              >
                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <span className="inline-flex items-center gap-2 font-medium">
                    <span
                      className={cn(
                        "size-2.5 shrink-0 rounded-full",
                        FUNNEL_STAGE_STYLES.REJECTED.dot
                      )}
                      aria-hidden="true"
                    />
                    <span>{rejectedStage.label}</span>
                    <span className="text-xs font-normal text-muted-foreground">
                      (closed out)
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-2 tabular-nums">
                    <span className="font-semibold">{rejectedStage.count}</span>
                    <span className="w-12 text-right text-xs text-muted-foreground">
                      {formatPct(rejectedStage.pctOfApplied)}
                    </span>
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    style={{
                      width: `${
                        rejectedStage.count > 0
                          ? Math.max(rejectedStage.barWidthPct, 4)
                          : 0
                      }%`,
                    }}
                    className={cn(
                      "h-full rounded-full transition-all duration-500",
                      FUNNEL_STAGE_STYLES.REJECTED.bar
                    )}
                  />
                </div>
              </button>
              <Link
                href="/applications?status=REJECTED"
                aria-label="View Rejected applications"
                title="Filter list by Rejected"
                className={cn(
                  buttonVariants({ variant: "ghost", size: "icon-sm" }),
                  "shrink-0 text-muted-foreground hover:text-foreground"
                )}
              >
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {selectedStageDetail && selectedStage ? (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2 py-0.5 font-medium",
                    selectedStageDetail.style.badgeBg
                  )}
                >
                  {selectedStageDetail.label}
                </span>
                <span className="text-muted-foreground">
                  {selectedStageDetail.style.description}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-medium tabular-nums text-foreground">
                  {selectedStageDetail.count}{" "}
                  {selectedStageDetail.count === 1 ? "role" : "roles"}
                  {selectedStageDetail.pctOfApplied !== null &&
                  selectedStage !== "WISHLIST"
                    ? ` (${selectedStageDetail.pctOfApplied}% of applied)`
                    : ""}
                </span>
                <Link
                  href={`/applications?status=${selectedStage}`}
                  className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
                >
                  View in List
                  <ArrowUpRight className="size-3" aria-hidden="true" />
                </Link>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* 8-Week Activity Trend */}
      <Card>
        <CardHeader className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>8-week activity trend</CardTitle>
            <CardDescription>
              Applications created or submitted per week (oldest to newest).
              Hover or focus a bar for details.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
            {activeWeekPoint ? (
              <span
                role="status"
                aria-live="polite"
                className="rounded-md border bg-muted/60 px-2 py-1 font-medium text-foreground"
              >
                Week of {activeWeekPoint.label}: {activeWeekPoint.count}{" "}
                {activeWeekPoint.count === 1 ? "role" : "roles"} (
                {activeWeekPoint.appliedCount} applied)
              </span>
            ) : (
              <span>
                {weeklyTotalCount} total in last 8 weeks
              </span>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div
            role="group"
            aria-label={`Weekly application activity over the last 8 weeks. Peak week: ${weeklyMaxCount} applications.`}
            className="relative pt-4"
          >
            {/* Subtle horizontal reference gridlines */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-4 bottom-8 flex flex-col justify-between"
            >
              <div className="flex items-center gap-2">
                <span className="w-5 text-right text-[10px] tabular-nums text-muted-foreground/70">
                  {chartCeiling}
                </span>
                <div className="h-px flex-1 border-t border-dashed border-border/70" />
              </div>
              {chartMidLabel !== null ? (
                <div className="flex items-center gap-2">
                  <span className="w-5 text-right text-[10px] tabular-nums text-muted-foreground/70">
                    {chartMidLabel}
                  </span>
                  <div className="h-px flex-1 border-t border-dashed border-border/50" />
                </div>
              ) : null}
              <div className="flex items-center gap-2">
                <span className="w-5 text-right text-[10px] tabular-nums text-muted-foreground/70">
                  0
                </span>
                <div className="h-px flex-1 border-t border-border" />
              </div>
            </div>

            {/* Bars */}
            <div className="relative z-10 ml-7 grid h-44 grid-cols-8 items-end gap-1.5 sm:gap-3">
              {weeklyTrend.map((week) => {
                const heightPct =
                  weeklyMaxCount > 0
                    ? Math.round((week.count / chartCeiling) * 100)
                    : 0;
                const isActive = activeWeekIso === week.weekStartIso;

                return (
                  <div
                    key={week.weekStartIso}
                    className="flex h-full flex-col items-center justify-end gap-2"
                  >
                    <button
                      type="button"
                      onMouseEnter={() => setActiveWeekIso(week.weekStartIso)}
                      onMouseLeave={() => setActiveWeekIso(null)}
                      onFocus={() => setActiveWeekIso(week.weekStartIso)}
                      onBlur={() => setActiveWeekIso(null)}
                      onClick={() =>
                        setActiveWeekIso((prev) =>
                          prev === week.weekStartIso ? null : week.weekStartIso
                        )
                      }
                      aria-label={`Week of ${week.label}: ${week.count} ${week.count === 1 ? "application" : "applications"}, ${week.appliedCount} submitted`}
                      className="group relative flex h-[calc(100%-1.5rem)] w-full items-end justify-center rounded-md px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {/* Hover/focus floating tooltip */}
                      <span
                        aria-hidden="true"
                        className={cn(
                          "pointer-events-none absolute -top-7 left-1/2 z-20 -translate-x-1/2 rounded-md border bg-popover px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-popover-foreground shadow-sm transition-opacity tabular-nums",
                          isActive
                            ? "opacity-100"
                            : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                        )}
                      >
                        {week.count}
                      </span>

                      <span
                        style={{
                          height:
                            week.count > 0 ? `${Math.max(heightPct, 8)}%` : "4px",
                        }}
                        className={cn(
                          "w-full max-w-10 rounded-t-md transition-all duration-300",
                          week.count === 0
                            ? "bg-muted-foreground/20"
                            : week.isCurrentWeek
                              ? "bg-sky-500 group-hover:bg-sky-400 dark:bg-sky-400 dark:group-hover:bg-sky-300"
                              : "bg-primary/75 group-hover:bg-primary dark:bg-primary/70 dark:group-hover:bg-primary",
                          isActive && "ring-2 ring-ring ring-offset-2 ring-offset-card"
                        )}
                      />
                    </button>

                    <span
                      className={cn(
                        "truncate text-[10px] sm:text-xs",
                        week.isCurrentWeek
                          ? "font-semibold text-foreground"
                          : "text-muted-foreground"
                      )}
                    >
                      {week.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Bottom 2-Column Grid: Work Mode Breakdown + Resume Version Performance */}
      <section className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-2">
        {/* Work Mode Breakdown */}
        <Card>
          <CardHeader>
            <CardTitle>Work mode breakdown</CardTitle>
            <CardDescription>
              Active applications grouped by remote, hybrid, on-site, or
              unspecified arrangement.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {/* Stacked proportion bar */}
            <div
              role="img"
              aria-label={`Work modes: ${workModes
                .map((m) => `${m.label} ${m.count} (${m.pct}%)`)
                .join(", ")}`}
              className="flex h-3 w-full overflow-hidden rounded-full bg-muted"
            >
              {workModes.map((item) => {
                if (item.count === 0) return null;
                return (
                  <div
                    key={item.mode}
                    style={{ width: `${(item.count / kpis.totalActive) * 100}%` }}
                    className={cn(
                      "h-full transition-all duration-500",
                      WORK_MODE_META[item.mode].barClass
                    )}
                    title={`${item.label}: ${item.count} (${item.pct}%)`}
                  />
                );
              })}
            </div>

            <div className="flex flex-col gap-1.5">
              {workModes.map((item) => {
                const meta = WORK_MODE_META[item.mode];
                const Icon = WORK_MODE_ICONS[item.mode];
                const isFilterable = item.mode !== "UNSPECIFIED";
                const rowContent = (
                  <>
                    <div className="flex items-center justify-between text-xs sm:text-sm">
                      <span className="inline-flex items-center gap-2 font-medium">
                        <Icon
                          className={cn(
                            "size-3.5 shrink-0",
                            meta.iconColorClass
                          )}
                          aria-hidden="true"
                        />
                        <span>{item.label}</span>
                        {isFilterable ? (
                          <ArrowUpRight
                            className="size-3 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                            aria-hidden="true"
                          />
                        ) : null}
                      </span>
                      <span className="tabular-nums text-muted-foreground">
                        <span className="font-semibold text-foreground">
                          {item.count}
                        </span>{" "}
                        · {item.pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        style={{
                          width: `${item.count > 0 ? Math.max(item.pct, 3) : 0}%`,
                        }}
                        className={cn(
                          "h-full rounded-full transition-all duration-500",
                          meta.barClass
                        )}
                      />
                    </div>
                  </>
                );

                if (isFilterable) {
                  return (
                    <Link
                      key={item.mode}
                      href={`/applications?workMode=${item.mode}`}
                      className="group -mx-2 flex flex-col gap-1 rounded-lg px-2 py-1.5 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {rowContent}
                    </Link>
                  );
                }

                return (
                  <div
                    key={item.mode}
                    className="-mx-2 flex flex-col gap-1 rounded-lg px-2 py-1.5"
                  >
                    {rowContent}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Resume Version Performance */}
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-2">
            <div>
              <CardTitle>Resume version performance</CardTitle>
              <CardDescription>
                Compare interview conversion across each attached resume
                version.
              </CardDescription>
            </div>
            <Link
              href="/settings/resume"
              className={buttonVariants({ variant: "ghost", size: "xs" })}
            >
              Manage
            </Link>
          </CardHeader>
          <CardContent>
            {resumePerformance.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed py-8 text-center">
                <FileText
                  className="size-5 text-muted-foreground"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium">No resumes uploaded yet</p>
                <p className="max-w-xs text-xs text-muted-foreground">
                  Upload resume versions and attach them when applying to track
                  which version gets more interviews.
                </p>
                <Link
                  href="/settings/resume"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Upload resume
                </Link>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Resume</TableHead>
                      <TableHead className="text-right">Apps</TableHead>
                      <TableHead className="text-right">Interviews+</TableHead>
                      <TableHead className="text-right">Rate</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {resumePerformance.map((row) => (
                      <TableRow key={row.resumeId ?? "unattached"}>
                        <TableCell className="max-w-[11rem] whitespace-normal">
                          <div className="flex items-center gap-2">
                            <FileText
                              className="size-3.5 shrink-0 text-muted-foreground"
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p
                                className={cn(
                                  "truncate text-xs font-medium sm:text-sm",
                                  row.resumeId === null &&
                                    "text-muted-foreground italic"
                                )}
                              >
                                {row.label}
                              </p>
                              {row.fileName && row.fileName !== row.label ? (
                                <p className="truncate text-[11px] text-muted-foreground">
                                  {row.fileName}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {row.applicationCount}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {row.interviewCount}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {row.interviewRatePct === null ? (
                            <span className="text-muted-foreground">—</span>
                          ) : (
                            <Badge
                              variant="outline"
                              className={cn(
                                "tabular-nums",
                                row.interviewRatePct >= 25
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                  : row.interviewRatePct > 0
                                    ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                                    : ""
                              )}
                            >
                              {row.interviewRatePct}%
                            </Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                {analytics.totalResumes === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Tip:{" "}
                    <Link
                      href="/settings/resume"
                      className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
                    >
                      upload a resume version
                    </Link>{" "}
                    to compare interview rates side by side.
                  </p>
                ) : null}
              </div>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
