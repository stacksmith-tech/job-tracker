import type { ApplicationStatus } from "@prisma/client";

export const MS_PER_HOUR = 1000 * 60 * 60;
export const MS_PER_DAY = MS_PER_HOUR * 24;
export const UPCOMING_INTERVIEW_LOOKBACK_HOURS = 2;
export const UPCOMING_INTERVIEW_WINDOW_DAYS = 14;

export const DEFAULT_FOLLOW_UP_DAYS: Partial<Record<ApplicationStatus, number>> = {
  APPLIED: 7,
  INTERVIEW: 3,
  OFFER: 2,
};

export const STALE_THRESHOLD_DAYS: Partial<Record<ApplicationStatus, number>> = {
  WISHLIST: 10,
  APPLIED: 7,
  INTERVIEW: 5,
  OFFER: 3,
};

export const GHOSTED_DAYS = 14;
export const DUE_SOON_DAYS = 2;

export type RadarUrgency = "overdue" | "due_soon" | "scheduled" | "none";

export type RadarApplicationInput = {
  id: string;
  company: string;
  role: string;
  url: string | null;
  status: ApplicationStatus;
  appliedAt: Date | null;
  followUpAt: Date | null;
  lastFollowedUpAt: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  interviewAt?: Date | null;
  interviewRound?: string | null;
  location?: string | null;
};

export type RadarEvaluation = {
  urgency: RadarUrgency;
  daysSinceTouch: number;
  daysSinceApplied: number | null;
  isGhosted: boolean;
  reason: string | null;
  nextFollowUpAt: Date | null;
  priorityScore: number;
};

export type ClassifiedRadarItem<
  T extends RadarApplicationInput = RadarApplicationInput,
> = {
  application: T;
  evaluation: RadarEvaluation;
};

export type UpcomingInterviewItem<
  T extends RadarApplicationInput = RadarApplicationInput,
> = {
  application: T;
  interviewAt: Date;
  interviewRound: string | null;
  location: string | null;
  isHappeningNow: boolean;
  daysUntil: number;
};

export type PipelineRadarClassification<
  T extends RadarApplicationInput = RadarApplicationInput,
> = {
  upcomingInterviews: UpcomingInterviewItem<T>[];
  overdue: ClassifiedRadarItem<T>[];
  dueToday: ClassifiedRadarItem<T>[];
  upcoming: ClassifiedRadarItem<T>[];
  stale: ClassifiedRadarItem<T>[];
  actionableCount: number;
};

export type PipelineMetrics = {
  activeTotal: number;
  overdueCount: number;
  dueSoonCount: number;
  needsAttentionCount: number;
  upcomingInterviewCount: number;
  ghostedCount: number;
  submittedCount: number;
  respondedCount: number;
  responseRatePct: number | null;
  offerCount: number;
  stageCounts: Record<ApplicationStatus, number>;
};

export type FollowUpProfile = {
  fullName?: string | null;
  email?: string | null;
  phone?: string | null;
  linkedinUrl?: string | null;
  githubUrl?: string | null;
};

export type FollowUpDraft = {
  subject: string;
  body: string;
};

export function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * MS_PER_DAY);
}

export function defaultFollowUpDate(
  status: ApplicationStatus,
  now: Date = new Date()
): Date | null {
  const days = DEFAULT_FOLLOW_UP_DAYS[status];
  if (!days) return null;
  return addDays(now, days);
}

export function resolveFollowUpOnStatusChange(
  nextStatus: ApplicationStatus,
  existingFollowUpAt: Date | null | undefined,
  now: Date = new Date()
): Date | null {
  if (nextStatus === "REJECTED" || nextStatus === "WISHLIST") {
    return null;
  }
  if (existingFollowUpAt && existingFollowUpAt.getTime() > now.getTime()) {
    return existingFollowUpAt;
  }
  return defaultFollowUpDate(nextStatus, now);
}

function wholeDaysBetween(earlier: Date, later: Date): number {
  return Math.max(0, Math.floor((later.getTime() - earlier.getTime()) / MS_PER_DAY));
}

export type GhostCheckInput = {
  status: ApplicationStatus;
  archivedAt: Date | null;
  appliedAt: Date | null;
  createdAt: Date;
  lastFollowedUpAt?: Date | null;
  interviewAt?: Date | null;
};

export function isApplicationGhosted(
  app: GhostCheckInput,
  now: Date = new Date()
): boolean {
  if (app.archivedAt || app.status !== "APPLIED") return false;
  if (app.interviewAt) return false;

  const baseDate = app.appliedAt ?? app.createdAt;
  const latestTouch =
    app.lastFollowedUpAt && app.lastFollowedUpAt.getTime() > baseDate.getTime()
      ? app.lastFollowedUpAt
      : baseDate;

  return now.getTime() - latestTouch.getTime() >= GHOSTED_DAYS * MS_PER_DAY;
}

export function evaluateApplicationRadar(
  app: RadarApplicationInput,
  now: Date = new Date()
): RadarEvaluation {
  const referenceDate =
    app.lastFollowedUpAt ?? app.appliedAt ?? app.updatedAt ?? app.createdAt;
  const daysSinceTouch = wholeDaysBetween(referenceDate, now);
  const daysSinceApplied = app.appliedAt
    ? wholeDaysBetween(app.appliedAt, now)
    : null;

  if (app.archivedAt || app.status === "REJECTED") {
    return {
      urgency: "none",
      daysSinceTouch,
      daysSinceApplied,
      isGhosted: false,
      reason: null,
      nextFollowUpAt: null,
      priorityScore: 0,
    };
  }

  const isGhosted = isApplicationGhosted(app, now);

  // 1. Explicit follow-up date takes priority when set.
  if (app.followUpAt) {
    const diffMs = app.followUpAt.getTime() - now.getTime();
    if (diffMs <= 0) {
      const overdueDays = wholeDaysBetween(app.followUpAt, now);
      const reason =
        overdueDays === 0
          ? "Follow-up due today"
          : `Follow-up overdue by ${overdueDays}d`;
      return {
        urgency: "overdue",
        daysSinceTouch,
        daysSinceApplied,
        isGhosted,
        reason,
        nextFollowUpAt: app.followUpAt,
        priorityScore: 1000 + overdueDays * 10 + (app.status === "OFFER" ? 50 : app.status === "INTERVIEW" ? 30 : 0),
      };
    }

    const daysUntil = Math.ceil(diffMs / MS_PER_DAY);
    if (daysUntil <= DUE_SOON_DAYS) {
      return {
        urgency: "due_soon",
        daysSinceTouch,
        daysSinceApplied,
        isGhosted,
        reason: daysUntil === 1 ? "Follow-up due tomorrow" : `Follow-up due in ${daysUntil} days`,
        nextFollowUpAt: app.followUpAt,
        priorityScore: 500 - daysUntil * 10,
      };
    }

    return {
      urgency: "scheduled",
      daysSinceTouch,
      daysSinceApplied,
      isGhosted,
      reason: `Check-in scheduled in ${daysUntil} days`,
      nextFollowUpAt: app.followUpAt,
      priorityScore: 100 - Math.min(daysUntil, 90),
    };
  }

  // 2. Fallback heuristic for applications without an explicit followUpAt date.
  const threshold = STALE_THRESHOLD_DAYS[app.status];
  if (threshold !== undefined && daysSinceTouch >= threshold) {
    let reason: string;
    if (app.status === "WISHLIST") {
      reason = `Saved ${daysSinceTouch}d ago — ready to apply?`;
    } else if (isGhosted) {
      reason = `No update in ${daysSinceTouch}d — follow up or archive`;
    } else if (app.status === "INTERVIEW") {
      reason = `Interview stage idle ${daysSinceTouch}d — send a check-in`;
    } else if (app.status === "OFFER") {
      reason = `Offer open ${daysSinceTouch}d — confirm next steps`;
    } else {
      reason = `Applied ${daysSinceTouch}d ago — good time to follow up`;
    }

    return {
      urgency: "overdue",
      daysSinceTouch,
      daysSinceApplied,
      isGhosted,
      reason,
      nextFollowUpAt: null,
      priorityScore: 900 + daysSinceTouch * 5,
    };
  }

  const impliedNext =
    threshold !== undefined ? addDays(referenceDate, threshold) : null;
  if (impliedNext) {
    const daysUntil = Math.ceil((impliedNext.getTime() - now.getTime()) / MS_PER_DAY);
    if (daysUntil <= DUE_SOON_DAYS && daysUntil > 0) {
      return {
        urgency: "due_soon",
        daysSinceTouch,
        daysSinceApplied,
        isGhosted,
        reason:
          app.status === "WISHLIST"
            ? `Saved ${daysSinceTouch}d ago`
            : `Follow-up recommended in ${daysUntil}d`,
        nextFollowUpAt: impliedNext,
        priorityScore: 400 - daysUntil * 10,
      };
    }
  }

  return {
    urgency: "scheduled",
    daysSinceTouch,
    daysSinceApplied,
    isGhosted,
    reason: null,
    nextFollowUpAt: impliedNext,
    priorityScore: 10,
  };
}

function startOfUtcDayMs(date: Date): number {
  return Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate()
  );
}

function isUpcomingInterviewCandidate(
  app: RadarApplicationInput,
  now: Date
): app is RadarApplicationInput & { interviewAt: Date } {
  if (app.archivedAt || app.status === "REJECTED" || app.status === "OFFER") {
    return false;
  }
  if (!(app.interviewAt instanceof Date)) {
    return false;
  }
  const interviewMs = app.interviewAt.getTime();
  if (Number.isNaN(interviewMs)) {
    return false;
  }
  const minMs = now.getTime() - UPCOMING_INTERVIEW_LOOKBACK_HOURS * MS_PER_HOUR;
  const maxMs = now.getTime() + UPCOMING_INTERVIEW_WINDOW_DAYS * MS_PER_DAY;
  return interviewMs >= minMs && interviewMs <= maxMs;
}

export function classifyPipelineRadar<T extends RadarApplicationInput>(
  applications: T[],
  now: Date = new Date()
): PipelineRadarClassification<T> {
  const upcomingInterviews: UpcomingInterviewItem<T>[] = [];
  const overdue: ClassifiedRadarItem<T>[] = [];
  const dueToday: ClassifiedRadarItem<T>[] = [];
  const upcoming: ClassifiedRadarItem<T>[] = [];
  const stale: ClassifiedRadarItem<T>[] = [];

  const todayStartMs = startOfUtcDayMs(now);
  const tomorrowStartMs = todayStartMs + MS_PER_DAY;
  const nowMs = now.getTime();

  for (const app of applications) {
    if (app.archivedAt || app.status === "REJECTED") {
      continue;
    }

    if (isUpcomingInterviewCandidate(app, now)) {
      const interviewMs = app.interviewAt.getTime();
      upcomingInterviews.push({
        application: app,
        interviewAt: app.interviewAt,
        interviewRound: app.interviewRound?.trim() || null,
        location: app.location?.trim() || null,
        isHappeningNow: interviewMs <= nowMs,
        daysUntil: Math.max(0, Math.floor((interviewMs - nowMs) / MS_PER_DAY)),
      });
    }

    const evaluation = evaluateApplicationRadar(app, now);
    const classified: ClassifiedRadarItem<T> = { application: app, evaluation };

    if (app.followUpAt) {
      const followUpMs = app.followUpAt.getTime();
      if (followUpMs < todayStartMs) {
        overdue.push(classified);
      } else if (followUpMs < tomorrowStartMs) {
        dueToday.push(
          evaluation.reason === "Follow-up due tomorrow"
            ? {
                application: app,
                evaluation: {
                  ...evaluation,
                  reason: "Follow-up due today",
                },
              }
            : classified
        );
      } else {
        upcoming.push(classified);
      }
    } else if (evaluation.urgency === "overdue") {
      stale.push(classified);
    } else {
      upcoming.push(classified);
    }
  }

  upcomingInterviews.sort((a, b) => {
    const diff = a.interviewAt.getTime() - b.interviewAt.getTime();
    if (diff !== 0) return diff;
    return a.application.company.localeCompare(b.application.company);
  });

  const byPriorityDesc = (
    a: ClassifiedRadarItem<T>,
    b: ClassifiedRadarItem<T>
  ) => b.evaluation.priorityScore - a.evaluation.priorityScore;

  overdue.sort(byPriorityDesc);
  dueToday.sort(byPriorityDesc);
  stale.sort(byPriorityDesc);
  upcoming.sort(byPriorityDesc);

  return {
    upcomingInterviews,
    overdue,
    dueToday,
    upcoming,
    stale,
    actionableCount:
      overdue.length +
      dueToday.length +
      stale.length +
      upcomingInterviews.length,
  };
}

export function computePipelineMetrics(
  applications: RadarApplicationInput[],
  now: Date = new Date()
): PipelineMetrics {
  const stageCounts: Record<ApplicationStatus, number> = {
    WISHLIST: 0,
    APPLIED: 0,
    INTERVIEW: 0,
    OFFER: 0,
    REJECTED: 0,
  };

  let activeTotal = 0;
  let overdueCount = 0;
  let dueSoonCount = 0;
  let upcomingInterviewCount = 0;
  let ghostedCount = 0;
  let submittedCount = 0;
  let respondedCount = 0;
  let offerCount = 0;

  for (const app of applications) {
    if (app.archivedAt) {
      continue;
    }

    activeTotal += 1;
    stageCounts[app.status] += 1;

    if (app.status !== "WISHLIST") {
      submittedCount += 1;
    }
    if (
      app.status === "INTERVIEW" ||
      app.status === "OFFER" ||
      app.status === "REJECTED"
    ) {
      respondedCount += 1;
    }
    if (app.status === "OFFER") {
      offerCount += 1;
    }

    if (isUpcomingInterviewCandidate(app, now)) {
      upcomingInterviewCount += 1;
    }

    const evalResult = evaluateApplicationRadar(app, now);
    if (evalResult.urgency === "overdue") overdueCount += 1;
    if (evalResult.urgency === "due_soon") dueSoonCount += 1;
    if (evalResult.isGhosted) ghostedCount += 1;
  }

  const responseRatePct =
    submittedCount > 0 ? Math.round((respondedCount / submittedCount) * 100) : null;

  return {
    activeTotal,
    overdueCount,
    dueSoonCount,
    needsAttentionCount: overdueCount + dueSoonCount,
    upcomingInterviewCount,
    ghostedCount,
    submittedCount,
    respondedCount,
    responseRatePct,
    offerCount,
    stageCounts,
  };
}

function formatSignOff(profile?: FollowUpProfile | null): string {
  const name = profile?.fullName?.trim() || "[Your Name]";
  const contactBits = [
    profile?.linkedinUrl?.trim(),
    profile?.githubUrl?.trim(),
    profile?.phone?.trim(),
  ].filter(Boolean);

  if (contactBits.length === 0) {
    return `Best regards,\n${name}`;
  }
  return `Best regards,\n${name}\n${contactBits.join(" | ")}`;
}

function formatFriendlyDate(date: Date | null): string | null {
  if (!date) return null;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function buildFollowUpDraft(
  app: Pick<RadarApplicationInput, "company" | "role" | "status" | "appliedAt">,
  profile?: FollowUpProfile | null
): FollowUpDraft {
  const company = app.company.trim();
  const role = app.role.trim();
  const appliedDate = formatFriendlyDate(app.appliedAt);
  const signOff = formatSignOff(profile);

  switch (app.status) {
    case "INTERVIEW":
      return {
        subject: `Following up: ${role} interview at ${company}`,
        body: [
          `Hi [Hiring Manager / Recruiter],`,
          ``,
          `Thank you again for taking the time to speak with me about the ${role} role at ${company}. I enjoyed learning more about the team and the problems you're tackling.`,
          ``,
          `I wanted to check in on next steps and share that I remain very excited about the opportunity. Please let me know if there is any additional information I can provide.`,
          ``,
          signOff,
        ].join("\n"),
      };

    case "OFFER":
      return {
        subject: `Next steps: ${role} offer at ${company}`,
        body: [
          `Hi [Hiring Manager / Recruiter],`,
          ``,
          `Thank you again for extending the offer for the ${role} position at ${company}. I'm really excited about the team.`,
          ``,
          `I wanted to follow up on a few quick details and confirm our timeline for next steps. Let me know when would be a good time to connect briefly.`,
          ``,
          signOff,
        ].join("\n"),
      };

    case "WISHLIST":
      return {
        subject: `Interest in ${role} at ${company}`,
        body: [
          `Hi [Name],`,
          ``,
          `I saw that ${company} is hiring for a ${role} and your work on the team caught my eye. I'm getting ready to apply and would love to hear your perspective on the role or team if you have a couple of minutes.`,
          ``,
          signOff,
        ].join("\n"),
      };

    case "APPLIED":
    default:
      return {
        subject: `Following up on my ${role} application — ${company}`,
        body: [
          `Hi [Recruiter / Hiring Team],`,
          ``,
          `I hope you're doing well. I applied for the ${role} role at ${company}${appliedDate ? ` on ${appliedDate}` : ""} and wanted to reiterate my strong interest in joining the team.`,
          ``,
          `If helpful, I'd be glad to share additional examples of my work or answer any questions about my background. Looking forward to hearing about next steps when you have a chance.`,
          ``,
          signOff,
        ].join("\n"),
      };
  }
}

export function buildMailtoHref(draft: FollowUpDraft): string {
  const params = new URLSearchParams({
    subject: draft.subject,
    body: draft.body,
  });
  return `mailto:?${params.toString().replace(/\+/g, "%20")}`;
}
