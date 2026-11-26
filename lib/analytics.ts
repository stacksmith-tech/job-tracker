import type { ApplicationStatus, WorkMode } from "@prisma/client";

const MS_PER_DAY = 1000 * 60 * 60 * 24;
export const GHOST_THRESHOLD_DAYS = 14;
export const VELOCITY_WEEKS = 8;

export type AnalyticsApplicationInput = {
  id?: string;
  status: ApplicationStatus;
  appliedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
  workMode: WorkMode | null;
  salaryRange: string | null;
  interviewAt: Date | null;
  lastFollowedUpAt?: Date | null;
  resumeId: string | null;
  company: string;
};

export type AnalyticsResumeInput = {
  id: string;
  label: string;
  fileName: string;
};

export type PipelineKpis = {
  totalActive: number;
  appliedOrBeyond: number;
  interviewOrBeyond: number;
  offerCount: number;
  rejectedCount: number;
  wishlistCount: number;
  respondedCount: number;
  ghostCount: number;
  responseRatePct: number | null;
  interviewRatePct: number | null;
  offerRatePct: number | null;
  ghostRatePct: number | null;
  avgDaysToInterview: number | null;
  interviewTimingCount: number;
};

export type FunnelStageKey = "WISHLIST" | "APPLIED" | "INTERVIEW" | "OFFER";

export type FunnelStageMetric = {
  stage: FunnelStageKey;
  label: string;
  /** Funnel count (saved for Wishlist, cumulative reached for Applied/Interview/Offer). */
  count: number;
  /** Applications currently sitting in this exact status. */
  currentCount: number;
  /** Percentage relative to Applied (appliedOrBeyond); null when appliedOrBeyond === 0. */
  pctOfApplied: number | null;
  /** Bar fill width percentage (0-100) scaled against the largest stage in the funnel. */
  barWidthPct: number;
};

export type RejectedStageMetric = {
  stage: "REJECTED";
  label: string;
  count: number;
  pctOfApplied: number | null;
  barWidthPct: number;
};

export type WeeklyVelocityPoint = {
  weekStartIso: string;
  label: string;
  count: number;
  appliedCount: number;
  isCurrentWeek: boolean;
};

export type WorkModeKey = WorkMode | "UNSPECIFIED";

export type WorkModeMetric = {
  mode: WorkModeKey;
  label: string;
  count: number;
  pct: number;
};

export type ResumePerformanceRow = {
  resumeId: string | null;
  label: string;
  fileName: string | null;
  applicationCount: number;
  appliedCount: number;
  interviewCount: number;
  offerCount: number;
  interviewRatePct: number | null;
};

export type PipelineAnalytics = {
  kpis: PipelineKpis;
  stageCounts: Record<ApplicationStatus, number>;
  funnel: FunnelStageMetric[];
  rejectedStage: RejectedStageMetric;
  weeklyTrend: WeeklyVelocityPoint[];
  weeklyMaxCount: number;
  weeklyTotalCount: number;
  workModes: WorkModeMetric[];
  resumePerformance: ResumePerformanceRow[];
  totalResumes: number;
};

function startOfUtcWeek(date: Date): Date {
  const utcDay = date.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMonday = (utcDay + 6) % 7;
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate() - diffToMonday
    )
  );
}

function formatUtcShortDate(date: Date): string {
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function toPct(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Math.round((numerator / denominator) * 100);
}

function isGhostedApplication(
  app: AnalyticsApplicationInput,
  nowMs: number
): boolean {
  if (app.status !== "APPLIED") return false;
  if (app.interviewAt) return false;

  const baseDate = app.appliedAt ?? app.createdAt;
  const latestTouch =
    app.lastFollowedUpAt && app.lastFollowedUpAt.getTime() > baseDate.getTime()
      ? app.lastFollowedUpAt
      : baseDate;

  return nowMs - latestTouch.getTime() >= GHOST_THRESHOLD_DAYS * MS_PER_DAY;
}

export function computePipelineAnalytics(
  applications: AnalyticsApplicationInput[],
  resumes: AnalyticsResumeInput[],
  now: Date = new Date()
): PipelineAnalytics {
  const nowMs = now.getTime();
  const activeApps = applications.filter((app) => !app.archivedAt);

  const stageCounts: Record<ApplicationStatus, number> = {
    WISHLIST: 0,
    APPLIED: 0,
    INTERVIEW: 0,
    OFFER: 0,
    REJECTED: 0,
  };

  const workModeCounts: Record<WorkModeKey, number> = {
    REMOTE: 0,
    HYBRID: 0,
    ONSITE: 0,
    UNSPECIFIED: 0,
  };

  // Build 8 weekly buckets (Monday UTC -> Monday UTC), oldest to newest.
  const currentWeekStart = startOfUtcWeek(now);
  const weekBuckets: Array<{
    startMs: number;
    endMs: number;
    point: WeeklyVelocityPoint;
  }> = [];

  for (let i = VELOCITY_WEEKS - 1; i >= 0; i -= 1) {
    const start = new Date(currentWeekStart.getTime() - i * 7 * MS_PER_DAY);
    const startMs = start.getTime();
    const endMs = startMs + 7 * MS_PER_DAY;
    weekBuckets.push({
      startMs,
      endMs,
      point: {
        weekStartIso: start.toISOString().slice(0, 10),
        label: formatUtcShortDate(start),
        count: 0,
        appliedCount: 0,
        isCurrentWeek: i === 0,
      },
    });
  }

  const firstBucketStartMs = weekBuckets[0]?.startMs ?? 0;
  const lastBucketEndMs = weekBuckets[weekBuckets.length - 1]?.endMs ?? 0;

  // Resume performance accumulators
  const resumeStatsMap = new Map<
    string,
    {
      resume: AnalyticsResumeInput;
      applicationCount: number;
      appliedCount: number;
      interviewCount: number;
      offerCount: number;
    }
  >();

  for (const resume of resumes) {
    resumeStatsMap.set(resume.id, {
      resume,
      applicationCount: 0,
      appliedCount: 0,
      interviewCount: 0,
      offerCount: 0,
    });
  }

  let noResumeStats = {
    applicationCount: 0,
    appliedCount: 0,
    interviewCount: 0,
    offerCount: 0,
  };

  let ghostCount = 0;
  let interviewDaysSum = 0;
  let interviewTimingCount = 0;

  for (const app of activeApps) {
    stageCounts[app.status] += 1;

    const modeKey: WorkModeKey = app.workMode ?? "UNSPECIFIED";
    workModeCounts[modeKey] += 1;

    if (isGhostedApplication(app, nowMs)) {
      ghostCount += 1;
    }

    if (app.appliedAt && app.interviewAt) {
      const diffMs = app.interviewAt.getTime() - app.appliedAt.getTime();
      if (diffMs >= 0) {
        interviewDaysSum += diffMs / MS_PER_DAY;
        interviewTimingCount += 1;
      }
    }

    // Weekly velocity bucket (use appliedAt when available, otherwise createdAt)
    const activityDate = app.appliedAt ?? app.createdAt;
    const activityMs = activityDate.getTime();
    if (activityMs >= firstBucketStartMs && activityMs < lastBucketEndMs) {
      const bucketIdx = Math.floor(
        (activityMs - firstBucketStartMs) / (7 * MS_PER_DAY)
      );
      const bucket = weekBuckets[bucketIdx];
      if (bucket) {
        bucket.point.count += 1;
        if (app.status !== "WISHLIST") {
          bucket.point.appliedCount += 1;
        }
      }
    }

    // Resume version attribution
    const isAppliedOrBeyond = app.status !== "WISHLIST";
    const isInterviewOrBeyond =
      app.status === "INTERVIEW" || app.status === "OFFER";
    const isOffer = app.status === "OFFER";

    const resumeEntry = app.resumeId ? resumeStatsMap.get(app.resumeId) : undefined;
    if (resumeEntry) {
      resumeEntry.applicationCount += 1;
      if (isAppliedOrBeyond) resumeEntry.appliedCount += 1;
      if (isInterviewOrBeyond) resumeEntry.interviewCount += 1;
      if (isOffer) resumeEntry.offerCount += 1;
    } else {
      noResumeStats = {
        applicationCount: noResumeStats.applicationCount + 1,
        appliedCount: noResumeStats.appliedCount + (isAppliedOrBeyond ? 1 : 0),
        interviewCount:
          noResumeStats.interviewCount + (isInterviewOrBeyond ? 1 : 0),
        offerCount: noResumeStats.offerCount + (isOffer ? 1 : 0),
      };
    }
  }

  const totalActive = activeApps.length;
  const wishlistCount = stageCounts.WISHLIST;
  const appliedOrBeyond =
    stageCounts.APPLIED +
    stageCounts.INTERVIEW +
    stageCounts.OFFER +
    stageCounts.REJECTED;
  const interviewOrBeyond = stageCounts.INTERVIEW + stageCounts.OFFER;
  const offerCount = stageCounts.OFFER;
  const rejectedCount = stageCounts.REJECTED;
  const respondedCount = interviewOrBeyond + rejectedCount;

  const avgDaysToInterview =
    interviewTimingCount > 0
      ? Math.round((interviewDaysSum / interviewTimingCount) * 10) / 10
      : null;

  const kpis: PipelineKpis = {
    totalActive,
    appliedOrBeyond,
    interviewOrBeyond,
    offerCount,
    rejectedCount,
    wishlistCount,
    respondedCount,
    ghostCount,
    responseRatePct: toPct(respondedCount, appliedOrBeyond),
    interviewRatePct: toPct(interviewOrBeyond, appliedOrBeyond),
    offerRatePct: toPct(offerCount, interviewOrBeyond),
    ghostRatePct: toPct(ghostCount, appliedOrBeyond),
    avgDaysToInterview,
    interviewTimingCount,
  };

  // Conversion funnel: ordered Wishlist, Applied, Interview, Offer + Rejected alongside
  const funnelMax = Math.max(wishlistCount, appliedOrBeyond, 1);

  const funnel: FunnelStageMetric[] = [
    {
      stage: "WISHLIST",
      label: "Wishlist",
      count: wishlistCount,
      currentCount: wishlistCount,
      pctOfApplied: toPct(wishlistCount, appliedOrBeyond),
      barWidthPct: totalActive > 0 ? Math.round((wishlistCount / funnelMax) * 100) : 0,
    },
    {
      stage: "APPLIED",
      label: "Applied",
      count: appliedOrBeyond,
      currentCount: stageCounts.APPLIED,
      pctOfApplied: appliedOrBeyond > 0 ? 100 : null,
      barWidthPct:
        appliedOrBeyond > 0 ? Math.round((appliedOrBeyond / funnelMax) * 100) : 0,
    },
    {
      stage: "INTERVIEW",
      label: "Interview",
      count: interviewOrBeyond,
      currentCount: stageCounts.INTERVIEW,
      pctOfApplied: toPct(interviewOrBeyond, appliedOrBeyond),
      barWidthPct:
        interviewOrBeyond > 0
          ? Math.round((interviewOrBeyond / funnelMax) * 100)
          : 0,
    },
    {
      stage: "OFFER",
      label: "Offer",
      count: offerCount,
      currentCount: stageCounts.OFFER,
      pctOfApplied: toPct(offerCount, appliedOrBeyond),
      barWidthPct:
        offerCount > 0 ? Math.round((offerCount / funnelMax) * 100) : 0,
    },
  ];

  const rejectedStage: RejectedStageMetric = {
    stage: "REJECTED",
    label: "Rejected",
    count: rejectedCount,
    pctOfApplied: toPct(rejectedCount, appliedOrBeyond),
    barWidthPct:
      rejectedCount > 0 ? Math.round((rejectedCount / funnelMax) * 100) : 0,
  };

  const weeklyTrend = weekBuckets.map((bucket) => bucket.point);
  const weeklyMaxCount = weeklyTrend.reduce(
    (max, item) => (item.count > max ? item.count : max),
    0
  );
  const weeklyTotalCount = weeklyTrend.reduce((sum, item) => sum + item.count, 0);

  const workModeOrder: Array<{ mode: WorkModeKey; label: string }> = [
    { mode: "REMOTE", label: "Remote" },
    { mode: "HYBRID", label: "Hybrid" },
    { mode: "ONSITE", label: "On-site" },
    { mode: "UNSPECIFIED", label: "Unspecified" },
  ];

  const workModes: WorkModeMetric[] = workModeOrder.map(({ mode, label }) => {
    const count = workModeCounts[mode];
    return {
      mode,
      label,
      count,
      pct: totalActive > 0 ? Math.round((count / totalActive) * 100) : 0,
    };
  });

  const resumeRows: ResumePerformanceRow[] = Array.from(resumeStatsMap.values())
    .map((entry) => ({
      resumeId: entry.resume.id,
      label: entry.resume.label.trim() || entry.resume.fileName,
      fileName: entry.resume.fileName,
      applicationCount: entry.applicationCount,
      appliedCount: entry.appliedCount,
      interviewCount: entry.interviewCount,
      offerCount: entry.offerCount,
      interviewRatePct: toPct(entry.interviewCount, entry.appliedCount),
    }))
    .sort((a, b) => {
      if (b.applicationCount !== a.applicationCount) {
        return b.applicationCount - a.applicationCount;
      }
      const rateA = a.interviewRatePct ?? -1;
      const rateB = b.interviewRatePct ?? -1;
      if (rateB !== rateA) return rateB - rateA;
      return a.label.localeCompare(b.label);
    });

  if (noResumeStats.applicationCount > 0) {
    resumeRows.push({
      resumeId: null,
      label: "No resume attached",
      fileName: null,
      applicationCount: noResumeStats.applicationCount,
      appliedCount: noResumeStats.appliedCount,
      interviewCount: noResumeStats.interviewCount,
      offerCount: noResumeStats.offerCount,
      interviewRatePct: toPct(
        noResumeStats.interviewCount,
        noResumeStats.appliedCount
      ),
    });
  }

  return {
    kpis,
    stageCounts,
    funnel,
    rejectedStage,
    weeklyTrend,
    weeklyMaxCount,
    weeklyTotalCount,
    workModes,
    resumePerformance: resumeRows,
    totalResumes: resumes.length,
  };
}
