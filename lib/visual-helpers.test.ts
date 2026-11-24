import { describe, expect, it } from "vitest";
import { resolveCompanyDomain } from "@/lib/company-domain";
import { computeWeeklyMomentum } from "@/lib/momentum";
import { addDays, type RadarApplicationInput } from "@/lib/pipeline-radar";

const NOW = new Date("2026-11-23T12:00:00.000Z");

function makeApp(
  overrides: Partial<RadarApplicationInput> = {}
): RadarApplicationInput {
  return {
    id: "app_1",
    company: "Stripe",
    role: "Software Engineer",
    url: "https://boards.greenhouse.io/stripe/jobs/1234",
    status: "APPLIED",
    appliedAt: addDays(NOW, -2),
    followUpAt: addDays(NOW, 5),
    lastFollowedUpAt: null,
    archivedAt: null,
    createdAt: addDays(NOW, -2),
    updatedAt: addDays(NOW, -2),
    ...overrides,
  };
}

describe("resolveCompanyDomain", () => {
  it("extracts company domains from ATS URLs, corporate subdomains, and known brands", () => {
    expect(
      resolveCompanyDomain("Stripe", "https://boards.greenhouse.io/stripe/jobs/1")
    ).toBe("stripe.com");
    expect(
      resolveCompanyDomain("Linear", "https://jobs.ashbyhq.com/linear/abc")
    ).toBe("linear.app");
    expect(
      resolveCompanyDomain("Airbnb", "https://careers.airbnb.com/positions/1")
    ).toBe("airbnb.com");
    expect(resolveCompanyDomain("Lemon.io", "https://remotive.com/remote-jobs/1")).toBe(
      "lemon.io"
    );
    expect(
      resolveCompanyDomain("Unknown Startup", "https://remotive.com/remote-jobs/2")
    ).toBeNull();
    expect(resolveCompanyDomain("SeedCo-Northwind", null)).toBeNull();
  });
});

describe("computeWeeklyMomentum", () => {
  it("counts last-7-days submissions, goal progress, and nearest upcoming check-in", () => {
    const apps = [
      makeApp({
        id: "1",
        company: "Stripe",
        status: "APPLIED",
        appliedAt: addDays(NOW, -2),
        followUpAt: addDays(NOW, 5),
      }),
      makeApp({
        id: "2",
        company: "Linear",
        status: "INTERVIEW",
        appliedAt: addDays(NOW, -4),
        followUpAt: addDays(NOW, 2),
      }),
      makeApp({
        id: "3",
        company: "Vercel",
        status: "OFFER",
        appliedAt: addDays(NOW, -15),
        followUpAt: addDays(NOW, 6),
      }),
      makeApp({
        id: "4",
        company: "Figma",
        status: "WISHLIST",
        appliedAt: null,
        followUpAt: null,
      }),
    ];

    const metrics = computeWeeklyMomentum(apps, NOW, 5);
    expect(metrics.weeklyAppliedCount).toBe(2);
    expect(metrics.weeklyGoal).toBe(5);
    expect(metrics.weeklyProgressPct).toBe(40);
    expect(metrics.interviewCount).toBe(1);
    expect(metrics.offerCount).toBe(1);
    expect(metrics.nextCheckIn?.company).toBe("Linear");
  });
});
