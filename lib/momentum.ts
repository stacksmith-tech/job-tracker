import { evaluateApplicationRadar, MS_PER_DAY, type RadarApplicationInput } from "@/lib/pipeline-radar";

export const DEFAULT_WEEKLY_GOAL = 5;

export type MomentumMetrics = {
  weeklyAppliedCount: number;
  weeklyGoal: number;
  weeklyProgressPct: number;
  activeTotal: number;
  interviewCount: number;
  offerCount: number;
  attentionCount: number;
  nextCheckIn: {
    company: string;
    dateLabel: string;
  } | null;
};

export function computeWeeklyMomentum(
  applications: RadarApplicationInput[],
  now: Date = new Date(),
  weeklyGoal: number = DEFAULT_WEEKLY_GOAL
): MomentumMetrics {
  const sevenDaysAgoMs = now.getTime() - 7 * MS_PER_DAY;

  let weeklyAppliedCount = 0;
  let activeTotal = 0;
  let interviewCount = 0;
  let offerCount = 0;
  let attentionCount = 0;
  let earliestFollowUp: { company: string; time: number; date: Date } | null = null;

  for (const app of applications) {
    // Count non-wishlist applications submitted in the last 7 days (even if later archived)
    if (app.status !== "WISHLIST") {
      const submittedDate = app.appliedAt ?? app.createdAt;
      if (submittedDate.getTime() >= sevenDaysAgoMs && submittedDate.getTime() <= now.getTime() + MS_PER_DAY) {
        weeklyAppliedCount += 1;
      }
    }

    if (app.archivedAt) continue;
    activeTotal += 1;
    if (app.status === "INTERVIEW") interviewCount += 1;
    if (app.status === "OFFER") offerCount += 1;

    const radar = evaluateApplicationRadar(app, now);
    if (radar.urgency === "overdue" || radar.urgency === "due_soon") {
      attentionCount += 1;
    }

    const candidateDate = app.followUpAt ?? radar.nextFollowUpAt;
    if (candidateDate && candidateDate.getTime() > now.getTime()) {
      const time = candidateDate.getTime();
      if (!earliestFollowUp || time < earliestFollowUp.time) {
        earliestFollowUp = { company: app.company, time, date: candidateDate };
      }
    }
  }

  const safeGoal = Math.max(1, weeklyGoal);
  const weeklyProgressPct = Math.min(
    100,
    Math.round((weeklyAppliedCount / safeGoal) * 100)
  );

  return {
    weeklyAppliedCount,
    weeklyGoal: safeGoal,
    weeklyProgressPct,
    activeTotal,
    interviewCount,
    offerCount,
    attentionCount,
    nextCheckIn: earliestFollowUp
      ? {
          company: earliestFollowUp.company,
          dateLabel: earliestFollowUp.date.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
          }),
        }
      : null,
  };
}
