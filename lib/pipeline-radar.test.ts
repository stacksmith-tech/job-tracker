import { beforeEach, describe, expect, it } from "vitest";
import {
  markFollowedUp,
  snoozeFollowUp,
  updateFollowUpDate,
} from "@/app/actions/radar";
import { prisma } from "@/lib/db";
import {
  addDays,
  buildFollowUpDraft,
  classifyPipelineRadar,
  computePipelineMetrics,
  evaluateApplicationRadar,
  isApplicationGhosted,
  MS_PER_HOUR,
  type RadarApplicationInput,
} from "@/lib/pipeline-radar";
import { mockUserId } from "../vitest.setup";

const USER_A = "user_A";
const USER_B = "user_B";
const NOW = new Date("2026-11-22T12:00:00.000Z");

function makeApp(
  overrides: Partial<RadarApplicationInput> = {}
): RadarApplicationInput {
  return {
    id: "app_1",
    company: "Northwind",
    role: "Software Engineer",
    url: "https://northwind.example/jobs/1",
    status: "APPLIED",
    appliedAt: addDays(NOW, -2),
    followUpAt: null,
    lastFollowedUpAt: null,
    archivedAt: null,
    createdAt: addDays(NOW, -2),
    updatedAt: addDays(NOW, -2),
    ...overrides,
  };
}

describe("pipeline radar evaluation", () => {
  it("flags overdue explicit follow-up dates", () => {
    const result = evaluateApplicationRadar(
      makeApp({ followUpAt: addDays(NOW, -2) }),
      NOW
    );
    expect(result.urgency).toBe("overdue");
    expect(result.reason).toContain("overdue by 2d");
  });

  it("flags follow-ups due within 48 hours as due_soon", () => {
    const result = evaluateApplicationRadar(
      makeApp({ followUpAt: addDays(NOW, 1) }),
      NOW
    );
    expect(result.urgency).toBe("due_soon");
    expect(result.reason).toBe("Follow-up due tomorrow");
  });

  it("detects stale Applied roles after 7 days and ghosted roles after 14 days", () => {
    const stale = evaluateApplicationRadar(
      makeApp({ appliedAt: addDays(NOW, -8), followUpAt: null }),
      NOW
    );
    expect(stale.urgency).toBe("overdue");
    expect(stale.isGhosted).toBe(false);

    const ghosted = evaluateApplicationRadar(
      makeApp({ appliedAt: addDays(NOW, -16), followUpAt: null }),
      NOW
    );
    expect(ghosted.urgency).toBe("overdue");
    expect(ghosted.isGhosted).toBe(true);
  });

  it("ignores rejected and archived applications", () => {
    expect(
      evaluateApplicationRadar(makeApp({ status: "REJECTED" }), NOW).urgency
    ).toBe("none");
    expect(
      evaluateApplicationRadar(makeApp({ archivedAt: addDays(NOW, -1) }), NOW)
        .urgency
    ).toBe("none");
  });

  it("computes funnel metrics and response rate aligned with analytics on active apps", () => {
    const apps = [
      makeApp({ id: "1", status: "WISHLIST", appliedAt: null }),
      makeApp({ id: "2", status: "APPLIED", appliedAt: addDays(NOW, -15) }),
      makeApp({ id: "3", status: "INTERVIEW", appliedAt: addDays(NOW, -6) }),
      makeApp({ id: "4", status: "OFFER", appliedAt: addDays(NOW, -10) }),
      makeApp({ id: "5", status: "REJECTED", appliedAt: addDays(NOW, -20) }),
      makeApp({
        id: "6",
        status: "OFFER",
        appliedAt: addDays(NOW, -25),
        archivedAt: addDays(NOW, -1),
      }),
    ];

    const metrics = computePipelineMetrics(apps, NOW);
    expect(metrics.activeTotal).toBe(5);
    expect(metrics.submittedCount).toBe(4);
    expect(metrics.respondedCount).toBe(3);
    expect(metrics.responseRatePct).toBe(75);
    expect(metrics.ghostedCount).toBe(1);
    expect(metrics.offerCount).toBe(1);
  });

  it("excludes APPLIED rows with interviewAt or recent follow-up from 14-day ghost check", () => {
    const withInterview = makeApp({
      id: "with_interview",
      status: "APPLIED",
      appliedAt: addDays(NOW, -20),
      interviewAt: addDays(NOW, 2),
    });
    const followedUp = makeApp({
      id: "followed_up",
      status: "APPLIED",
      appliedAt: addDays(NOW, -20),
      lastFollowedUpAt: addDays(NOW, -4),
    });
    const silent = makeApp({
      id: "silent",
      status: "APPLIED",
      appliedAt: addDays(NOW, -15),
    });

    expect(isApplicationGhosted(withInterview, NOW)).toBe(false);
    expect(evaluateApplicationRadar(withInterview, NOW).isGhosted).toBe(false);
    expect(isApplicationGhosted(followedUp, NOW)).toBe(false);
    expect(evaluateApplicationRadar(followedUp, NOW).isGhosted).toBe(false);
    expect(isApplicationGhosted(silent, NOW)).toBe(true);
    expect(evaluateApplicationRadar(silent, NOW).isGhosted).toBe(true);
  });

  it("generates personalized follow-up email drafts", () => {
    const draft = buildFollowUpDraft(
      {
        company: "Acme Corp",
        role: "Backend Engineer",
        status: "INTERVIEW",
        appliedAt: addDays(NOW, -5),
      },
      {
        fullName: "Ada Lovelace",
        linkedinUrl: "https://linkedin.com/in/ada",
      }
    );

    expect(draft.subject).toContain("Backend Engineer");
    expect(draft.subject).toContain("Acme Corp");
    expect(draft.body).toContain("Ada Lovelace");
    expect(draft.body).toContain("https://linkedin.com/in/ada");
  });

  it("classifies upcoming interviews within [now - 2h, now + 14d] sorted soonest first", () => {
    const apps = [
      makeApp({
        id: "soon_2",
        company: "Beta",
        status: "INTERVIEW",
        interviewAt: addDays(NOW, 5),
        interviewRound: "Onsite",
        location: "Remote",
      }),
      makeApp({
        id: "happening_now",
        company: "Alpha",
        status: "INTERVIEW",
        interviewAt: new Date(NOW.getTime() - 1 * MS_PER_HOUR),
        interviewRound: "Phone Screen",
      }),
      makeApp({
        id: "too_old",
        company: "PastCo",
        status: "INTERVIEW",
        interviewAt: new Date(NOW.getTime() - 3 * MS_PER_HOUR),
      }),
      makeApp({
        id: "too_far",
        company: "FarCo",
        status: "INTERVIEW",
        interviewAt: addDays(NOW, 15),
      }),
      makeApp({
        id: "offer_excluded",
        company: "OfferCo",
        status: "OFFER",
        interviewAt: addDays(NOW, 1),
      }),
      makeApp({
        id: "rejected_excluded",
        company: "RejectedCo",
        status: "REJECTED",
        interviewAt: addDays(NOW, 1),
      }),
      makeApp({
        id: "archived_excluded",
        company: "ArchivedCo",
        status: "INTERVIEW",
        archivedAt: addDays(NOW, -1),
        interviewAt: addDays(NOW, 1),
      }),
    ];

    const classified = classifyPipelineRadar(apps, NOW);
    expect(classified.upcomingInterviews.map((i) => i.application.id)).toEqual([
      "happening_now",
      "soon_2",
    ]);
    expect(classified.upcomingInterviews[0]?.isHappeningNow).toBe(true);
    expect(classified.upcomingInterviews[0]?.interviewRound).toBe("Phone Screen");
    expect(classified.upcomingInterviews[1]?.isHappeningNow).toBe(false);
    expect(classified.upcomingInterviews[1]?.location).toBe("Remote");

    const metrics = computePipelineMetrics(apps, NOW);
    expect(metrics.upcomingInterviewCount).toBe(2);
  });

  it("classifies overdue, dueToday, stale, upcoming, and actionableCount", () => {
    const apps = [
      makeApp({
        id: "overdue_app",
        followUpAt: addDays(NOW, -2),
      }),
      makeApp({
        id: "due_today_app",
        followUpAt: new Date("2026-11-22T18:00:00.000Z"),
      }),
      makeApp({
        id: "stale_app",
        appliedAt: addDays(NOW, -10),
        followUpAt: null,
      }),
      makeApp({
        id: "upcoming_app",
        followUpAt: addDays(NOW, 4),
      }),
      makeApp({
        id: "interview_app",
        status: "INTERVIEW",
        followUpAt: addDays(NOW, 6),
        interviewAt: addDays(NOW, 2),
        interviewRound: "Technical",
      }),
    ];

    const classified = classifyPipelineRadar(apps, NOW);
    expect(classified.overdue.map((i) => i.application.id)).toEqual([
      "overdue_app",
    ]);
    expect(classified.dueToday.map((i) => i.application.id)).toEqual([
      "due_today_app",
    ]);
    expect(classified.stale.map((i) => i.application.id)).toEqual([
      "stale_app",
    ]);
    expect(classified.upcoming.map((i) => i.application.id)).toContain(
      "upcoming_app"
    );
    expect(classified.upcomingInterviews.map((i) => i.application.id)).toEqual([
      "interview_app",
    ]);
    expect(classified.actionableCount).toBe(4);
  });
});

describe("radar server actions and user isolation", () => {
  beforeEach(() => {
    mockUserId.mockImplementation(async () => USER_A);
  });

  it("markFollowedUp logs a timeline note and schedules the next check-in", async () => {
    const app = await prisma.application.create({
      data: {
        userId: USER_A,
        company: "FollowCo",
        role: "Engineer",
        status: "APPLIED",
        appliedAt: addDays(NOW, -10),
        followUpAt: addDays(NOW, -3),
      },
    });

    await markFollowedUp(app.id);

    const updated = await prisma.application.findUnique({ where: { id: app.id } });
    expect(updated?.lastFollowedUpAt).toBeInstanceOf(Date);
    expect(updated?.followUpAt?.getTime()).toBeGreaterThan(Date.now());

    const notes = await prisma.applicationNote.findMany({
      where: { applicationId: app.id },
    });
    expect(notes).toHaveLength(1);
    expect(notes[0]?.body).toMatch(/Followed up/i);
  });

  it("snoozeFollowUp and updateFollowUpDate respect user ownership", async () => {
    const theirs = await prisma.application.create({
      data: {
        userId: USER_B,
        company: "SecretCo",
        role: "Engineer",
        status: "APPLIED",
      },
    });

    await expect(markFollowedUp(theirs.id)).rejects.toThrow(
      "Application not found."
    );
    await expect(snoozeFollowUp(theirs.id, 7)).rejects.toThrow(
      "Application not found."
    );

    const form = new FormData();
    form.set("followUpAt", "2026-12-01");
    await expect(updateFollowUpDate(theirs.id, form)).rejects.toThrow(
      "Application not found."
    );
  });
});
