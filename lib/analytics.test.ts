import { describe, expect, it } from "vitest";
import {
  computePipelineAnalytics,
  VELOCITY_WEEKS,
  type AnalyticsApplicationInput,
  type AnalyticsResumeInput,
} from "@/lib/analytics";
import {
  computePipelineMetrics,
  type RadarApplicationInput,
} from "@/lib/pipeline-radar";

const MS_PER_DAY = 1000 * 60 * 60 * 24;
// Wednesday, Nov 25, 2026 12:00 UTC -> Monday of current week is Nov 23, 2026
const NOW = new Date("2026-11-25T12:00:00.000Z");

function daysAgo(days: number): Date {
  return new Date(NOW.getTime() - days * MS_PER_DAY);
}

function makeApp(
  overrides: Partial<AnalyticsApplicationInput> = {}
): AnalyticsApplicationInput {
  return {
    id: "app_default",
    status: "APPLIED",
    appliedAt: daysAgo(3),
    createdAt: daysAgo(3),
    updatedAt: daysAgo(3),
    archivedAt: null,
    workMode: null,
    salaryRange: null,
    interviewAt: null,
    lastFollowedUpAt: null,
    resumeId: null,
    company: "Acme",
    ...overrides,
  };
}

function makeResume(
  overrides: Partial<AnalyticsResumeInput> = {}
): AnalyticsResumeInput {
  return {
    id: "res_1",
    label: "Backend v2",
    fileName: "backend-v2.pdf",
    ...overrides,
  };
}

describe("computePipelineAnalytics", () => {
  it("handles empty applications and resumes cleanly with null rates", () => {
    const result = computePipelineAnalytics([], [], NOW);

    expect(result.kpis).toEqual({
      totalActive: 0,
      appliedOrBeyond: 0,
      interviewOrBeyond: 0,
      offerCount: 0,
      rejectedCount: 0,
      wishlistCount: 0,
      respondedCount: 0,
      ghostCount: 0,
      responseRatePct: null,
      interviewRatePct: null,
      offerRatePct: null,
      ghostRatePct: null,
      avgDaysToInterview: null,
      interviewTimingCount: 0,
    });

    expect(result.funnel.map((s) => s.stage)).toEqual([
      "WISHLIST",
      "APPLIED",
      "INTERVIEW",
      "OFFER",
    ]);
    expect(result.funnel.every((s) => s.count === 0)).toBe(true);
    expect(result.rejectedStage.count).toBe(0);
    expect(result.rejectedStage.pctOfApplied).toBeNull();
    expect(result.weeklyTrend).toHaveLength(VELOCITY_WEEKS);
    expect(result.weeklyMaxCount).toBe(0);
    expect(result.weeklyTotalCount).toBe(0);
    expect(result.workModes.map((w) => w.mode)).toEqual([
      "REMOTE",
      "HYBRID",
      "ONSITE",
      "UNSPECIFIED",
    ]);
    expect(result.workModes.every((w) => w.count === 0 && w.pct === 0)).toBe(
      true
    );
    expect(result.resumePerformance).toEqual([]);
  });

  it("excludes archived applications from all active metrics", () => {
    const apps = [
      makeApp({ id: "active", status: "INTERVIEW", workMode: "REMOTE" }),
      makeApp({
        id: "archived",
        status: "OFFER",
        archivedAt: daysAgo(1),
        workMode: "ONSITE",
      }),
    ];

    const result = computePipelineAnalytics(apps, [], NOW);

    expect(result.kpis.totalActive).toBe(1);
    expect(result.kpis.offerCount).toBe(0);
    expect(result.kpis.interviewOrBeyond).toBe(1);
    expect(result.workModes.find((w) => w.mode === "REMOTE")?.count).toBe(1);
    expect(result.workModes.find((w) => w.mode === "ONSITE")?.count).toBe(0);
  });

  it("computes KPIs, conversion funnel, ghost rate, and average days to interview accurately", () => {
    const apps = [
      // 2 Wishlist
      makeApp({ id: "w1", status: "WISHLIST", appliedAt: null }),
      makeApp({ id: "w2", status: "WISHLIST", appliedAt: null }),
      // 2 Applied: 1 fresh, 1 ghosted (18d ago, no follow-up/interview)
      makeApp({ id: "a1", status: "APPLIED", appliedAt: daysAgo(4) }),
      makeApp({ id: "a2", status: "APPLIED", appliedAt: daysAgo(18) }),
      // 1 Applied 20d ago BUT followed up 5d ago -> NOT ghosted
      makeApp({
        id: "a3",
        status: "APPLIED",
        appliedAt: daysAgo(20),
        lastFollowedUpAt: daysAgo(5),
      }),
      // 1 Applied 16d ago BUT has interviewAt scheduled -> NOT ghosted
      makeApp({
        id: "a4",
        status: "APPLIED",
        appliedAt: daysAgo(16),
        interviewAt: daysAgo(10), // 6 days after appliedAt
      }),
      // 2 Interview (one with appliedAt -> interviewAt = 5d, one with null interviewAt)
      makeApp({
        id: "i1",
        status: "INTERVIEW",
        appliedAt: daysAgo(12),
        interviewAt: daysAgo(7), // 5 days
      }),
      makeApp({
        id: "i2",
        status: "INTERVIEW",
        appliedAt: daysAgo(8),
        interviewAt: null,
      }),
      // 1 Offer (appliedAt -> interviewAt = 10d)
      makeApp({
        id: "o1",
        status: "OFFER",
        appliedAt: daysAgo(25),
        interviewAt: daysAgo(15), // 10 days
      }),
      // 1 Rejected
      makeApp({
        id: "r1",
        status: "REJECTED",
        appliedAt: daysAgo(30),
      }),
    ];

    const result = computePipelineAnalytics(apps, [], NOW);

    // Total active = 10; appliedOrBeyond = 8 (4 APPLIED + 2 INTERVIEW + 1 OFFER + 1 REJECTED)
    // interviewOrBeyond = 3 (2 INTERVIEW + 1 OFFER); offerCount = 1; rejected = 1
    // respondedCount = 4 (3 interview+ + 1 rejected) -> 4/8 = 50%
    // interviewRatePct = 3/8 = 38% (37.5 rounds to 38)
    // offerRatePct = 1/3 = 33%
    // ghostCount = 1 (only a2) -> 1/8 = 13% (12.5 rounds to 13)
    // avgDaysToInterview = (6 + 5 + 10) / 3 = 7.0
    expect(result.kpis.totalActive).toBe(10);
    expect(result.kpis.wishlistCount).toBe(2);
    expect(result.kpis.appliedOrBeyond).toBe(8);
    expect(result.kpis.interviewOrBeyond).toBe(3);
    expect(result.kpis.offerCount).toBe(1);
    expect(result.kpis.rejectedCount).toBe(1);
    expect(result.kpis.respondedCount).toBe(4);
    expect(result.kpis.responseRatePct).toBe(50);
    expect(result.kpis.interviewRatePct).toBe(38);
    expect(result.kpis.offerRatePct).toBe(33);
    expect(result.kpis.ghostCount).toBe(1);
    expect(result.kpis.ghostRatePct).toBe(13);
    expect(result.kpis.avgDaysToInterview).toBe(7);
    expect(result.kpis.interviewTimingCount).toBe(3);

    // Funnel assertions
    expect(result.funnel).toEqual([
      {
        stage: "WISHLIST",
        label: "Wishlist",
        count: 2,
        currentCount: 2,
        pctOfApplied: 25,
        barWidthPct: 25,
      },
      {
        stage: "APPLIED",
        label: "Applied",
        count: 8,
        currentCount: 4,
        pctOfApplied: 100,
        barWidthPct: 100,
      },
      {
        stage: "INTERVIEW",
        label: "Interview",
        count: 3,
        currentCount: 2,
        pctOfApplied: 38,
        barWidthPct: 38,
      },
      {
        stage: "OFFER",
        label: "Offer",
        count: 1,
        currentCount: 1,
        pctOfApplied: 13,
        barWidthPct: 13,
      },
    ]);

    expect(result.rejectedStage).toEqual({
      stage: "REJECTED",
      label: "Rejected",
      count: 1,
      pctOfApplied: 13,
      barWidthPct: 13,
    });
  });

  it("ignores invalid negative interview timings (interviewAt before appliedAt)", () => {
    const apps = [
      makeApp({
        id: "bad",
        status: "INTERVIEW",
        appliedAt: daysAgo(5),
        interviewAt: daysAgo(10),
      }),
    ];

    const result = computePipelineAnalytics(apps, [], NOW);
    expect(result.kpis.avgDaysToInterview).toBeNull();
    expect(result.kpis.interviewTimingCount).toBe(0);
  });

  it("builds an 8-week velocity trend oldest-to-newest with short labels and max scaling", () => {
    // Current week starts Mon Nov 23, 2026 (index 7)
    // 7 weeks ago starts Mon Oct 5, 2026 (index 0)
    const apps = [
      // Current week (Nov 23 - Nov 29): 2 apps
      makeApp({
        id: "cur1",
        status: "APPLIED",
        appliedAt: new Date("2026-11-24T10:00:00.000Z"),
      }),
      makeApp({
        id: "cur2",
        status: "WISHLIST",
        appliedAt: null,
        createdAt: new Date("2026-11-25T09:00:00.000Z"),
      }),
      // Previous week (Nov 16 - Nov 22): 3 apps
      makeApp({
        id: "prev1",
        status: "APPLIED",
        appliedAt: new Date("2026-11-16T00:00:00.000Z"),
      }),
      makeApp({
        id: "prev2",
        status: "INTERVIEW",
        appliedAt: new Date("2026-11-18T12:00:00.000Z"),
      }),
      makeApp({
        id: "prev3",
        status: "OFFER",
        appliedAt: new Date("2026-11-22T23:59:00.000Z"),
      }),
      // Oldest bucket in window (Oct 5 - Oct 11): 1 app
      makeApp({
        id: "old1",
        status: "REJECTED",
        appliedAt: new Date("2026-10-06T12:00:00.000Z"),
      }),
      // Outside 8-week window (Sept 2026): excluded from trend
      makeApp({
        id: "too_old",
        status: "REJECTED",
        appliedAt: new Date("2026-09-20T12:00:00.000Z"),
      }),
    ];

    const result = computePipelineAnalytics(apps, [], NOW);

    expect(result.weeklyTrend).toHaveLength(8);
    expect(result.weeklyTrend[0]).toMatchObject({
      weekStartIso: "2026-10-05",
      label: "Oct 5",
      count: 1,
      appliedCount: 1,
      isCurrentWeek: false,
    });
    expect(result.weeklyTrend[6]).toMatchObject({
      weekStartIso: "2026-11-16",
      label: "Nov 16",
      count: 3,
      appliedCount: 3,
      isCurrentWeek: false,
    });
    expect(result.weeklyTrend[7]).toMatchObject({
      weekStartIso: "2026-11-23",
      label: "Nov 23",
      count: 2,
      appliedCount: 1,
      isCurrentWeek: true,
    });
    expect(result.weeklyMaxCount).toBe(3);
    expect(result.weeklyTotalCount).toBe(6);
  });

  it("computes work mode breakdown across REMOTE, HYBRID, ONSITE, and UNSPECIFIED", () => {
    const apps = [
      makeApp({ id: "1", workMode: "REMOTE" }),
      makeApp({ id: "2", workMode: "REMOTE" }),
      makeApp({ id: "3", workMode: "HYBRID" }),
      makeApp({ id: "4", workMode: "ONSITE" }),
      makeApp({ id: "5", workMode: null }),
    ];

    const result = computePipelineAnalytics(apps, [], NOW);

    expect(result.workModes).toEqual([
      { mode: "REMOTE", label: "Remote", count: 2, pct: 40 },
      { mode: "HYBRID", label: "Hybrid", count: 1, pct: 20 },
      { mode: "ONSITE", label: "On-site", count: 1, pct: 20 },
      { mode: "UNSPECIFIED", label: "Unspecified", count: 1, pct: 20 },
    ]);
  });

  it("tracks resume version performance including unused resumes and unattached applications", () => {
    const resumes = [
      makeResume({ id: "r_fe", label: "Frontend", fileName: "fe.pdf" }),
      makeResume({ id: "r_be", label: "Backend", fileName: "be.pdf" }),
      makeResume({ id: "r_unused", label: "Staff Draft", fileName: "staff.pdf" }),
    ];

    const apps = [
      // Frontend: 3 apps (all applied), 2 interview+ (1 INTERVIEW, 1 OFFER) -> 67%
      makeApp({ id: "1", status: "APPLIED", resumeId: "r_fe" }),
      makeApp({ id: "2", status: "INTERVIEW", resumeId: "r_fe" }),
      makeApp({ id: "3", status: "OFFER", resumeId: "r_fe" }),
      // Backend: 2 apps (1 WISHLIST, 1 APPLIED), 0 interview -> 0%
      makeApp({ id: "4", status: "WISHLIST", appliedAt: null, resumeId: "r_be" }),
      makeApp({ id: "5", status: "APPLIED", resumeId: "r_be" }),
      // Unattached: 2 apps (1 APPLIED, 1 INTERVIEW) -> 50%
      makeApp({ id: "6", status: "APPLIED", resumeId: null }),
      makeApp({ id: "7", status: "INTERVIEW", resumeId: "deleted_resume_id" }),
    ];

    const result = computePipelineAnalytics(apps, resumes, NOW);

    expect(result.totalResumes).toBe(3);
    expect(result.resumePerformance).toEqual([
      {
        resumeId: "r_fe",
        label: "Frontend",
        fileName: "fe.pdf",
        applicationCount: 3,
        appliedCount: 3,
        interviewCount: 2,
        offerCount: 1,
        interviewRatePct: 67,
      },
      {
        resumeId: "r_be",
        label: "Backend",
        fileName: "be.pdf",
        applicationCount: 2,
        appliedCount: 1,
        interviewCount: 0,
        offerCount: 0,
        interviewRatePct: 0,
      },
      {
        resumeId: "r_unused",
        label: "Staff Draft",
        fileName: "staff.pdf",
        applicationCount: 0,
        appliedCount: 0,
        interviewCount: 0,
        offerCount: 0,
        interviewRatePct: null,
      },
      {
        resumeId: null,
        label: "No resume attached",
        fileName: null,
        applicationCount: 2,
        appliedCount: 2,
        interviewCount: 1,
        offerCount: 0,
        interviewRatePct: 50,
      },
    ]);
  });

  it("omits 'No resume attached' row when every application has a valid resume", () => {
    const resumes = [makeResume({ id: "r_1", label: "Main", fileName: "main.pdf" })];
    const apps = [makeApp({ id: "1", status: "INTERVIEW", resumeId: "r_1" })];

    const result = computePipelineAnalytics(apps, resumes, NOW);
    expect(result.resumePerformance).toHaveLength(1);
    expect(result.resumePerformance[0]?.resumeId).toBe("r_1");
    expect(result.resumePerformance[0]?.interviewRatePct).toBe(100);
  });

  it("stays in exact metric parity with Radar computePipelineMetrics on the same pipeline", () => {
    const sharedApps: Array<AnalyticsApplicationInput & RadarApplicationInput> = [
      {
        ...makeApp({ id: "w1", status: "WISHLIST", appliedAt: null }),
        id: "w1",
        role: "Engineer",
        url: null,
        followUpAt: null,
        lastFollowedUpAt: null,
      },
      {
        ...makeApp({ id: "a_ghost", status: "APPLIED", appliedAt: daysAgo(18) }),
        id: "a_ghost",
        role: "Engineer",
        url: null,
        followUpAt: new Date(NOW.getTime() + 2 * MS_PER_DAY),
        lastFollowedUpAt: null,
      },
      {
        ...makeApp({
          id: "a_with_interview",
          status: "APPLIED",
          appliedAt: daysAgo(19),
          interviewAt: daysAgo(2),
        }),
        id: "a_with_interview",
        role: "Engineer",
        url: null,
        followUpAt: null,
        lastFollowedUpAt: null,
      },
      {
        ...makeApp({
          id: "a_followed",
          status: "APPLIED",
          appliedAt: daysAgo(20),
          lastFollowedUpAt: daysAgo(5),
        }),
        id: "a_followed",
        role: "Engineer",
        url: null,
        followUpAt: null,
        lastFollowedUpAt: daysAgo(5),
      },
      {
        ...makeApp({ id: "i1", status: "INTERVIEW", appliedAt: daysAgo(10) }),
        id: "i1",
        role: "Engineer",
        url: null,
        followUpAt: null,
        lastFollowedUpAt: null,
      },
      {
        ...makeApp({ id: "o1", status: "OFFER", appliedAt: daysAgo(25) }),
        id: "o1",
        role: "Engineer",
        url: null,
        followUpAt: null,
        lastFollowedUpAt: null,
      },
      {
        ...makeApp({ id: "r1", status: "REJECTED", appliedAt: daysAgo(30) }),
        id: "r1",
        role: "Engineer",
        url: null,
        followUpAt: null,
        lastFollowedUpAt: null,
      },
      {
        ...makeApp({
          id: "archived_offer",
          status: "OFFER",
          appliedAt: daysAgo(40),
          archivedAt: daysAgo(3),
        }),
        id: "archived_offer",
        role: "Engineer",
        url: null,
        followUpAt: null,
        lastFollowedUpAt: null,
      },
    ];

    const analytics = computePipelineAnalytics(sharedApps, [], NOW);
    const radar = computePipelineMetrics(sharedApps, NOW);

    expect(radar.activeTotal).toBe(analytics.kpis.totalActive);
    expect(radar.submittedCount).toBe(analytics.kpis.appliedOrBeyond);
    expect(radar.respondedCount).toBe(analytics.kpis.respondedCount);
    expect(radar.responseRatePct).toBe(analytics.kpis.responseRatePct);
    expect(radar.offerCount).toBe(analytics.kpis.offerCount);
    expect(radar.ghostedCount).toBe(analytics.kpis.ghostCount);
    expect(radar.stageCounts).toEqual(analytics.stageCounts);
  });
});
