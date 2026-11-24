import { beforeEach, describe, expect, it } from "vitest";
import { saveDiscoveredJob } from "@/app/actions/discover";
import { prisma } from "@/lib/db";
import {
  jobMatchesLocation,
  makeSnippet,
  rankDiscoveredJobs,
  scoreJobAgainstProfile,
  stripHtml,
  type DiscoveredJob,
} from "@/lib/job-matcher";
import { mockUserId } from "../vitest.setup";

const USER_A = "user_A";
const USER_B = "user_B";
const NOW = new Date("2026-11-22T12:00:00.000Z");

function makeJob(overrides: Partial<DiscoveredJob> = {}): DiscoveredJob {
  return {
    externalId: "remotive:1",
    source: "remotive",
    company: "Northwind",
    role: "Full Stack Software Engineer",
    url: "https://northwind.example/jobs/1",
    location: "Remote",
    remote: true,
    salary: "$150k - $180k",
    tags: ["TypeScript", "React", "PostgreSQL"],
    snippet: "Build modern TypeScript and React apps with PostgreSQL.",
    searchText:
      "We build modern TypeScript, React, Node.js, and PostgreSQL web apps.",
    publishedAt: "2026-11-21T12:00:00.000Z",
    ...overrides,
  };
}

describe("job matcher and ranking", () => {
  it("strips HTML cleanly and creates bounded snippets", () => {
    const clean = stripHtml("<p>Hello <b>TypeScript</b> &amp; React!</p>");
    expect(clean).toBe("Hello TypeScript & React!");
    expect(makeSnippet("a".repeat(300), 50).length).toBeLessThanOrEqual(50);
  });

  it("matches skills with word boundaries and special characters", () => {
    const job = makeJob({
      searchText: "Looking for good C++ and Node.js skills, not golang.",
      tags: ["C++", "Node.js"],
    });

    const result = scoreJobAgainstProfile(
      job,
      {
        headline: "Software Engineer",
        skills: ["Languages: Go", "Web and APIs: C++", "Node.js", "Python"],
      },
      NOW
    );

    expect(result.matchedSkills).toEqual(["C++", "Node.js"]);
    expect(result.matchedSkills).not.toContain("Go");
    expect(result.matchScore).toBeGreaterThan(50);
  });

  it("ranks stronger matches higher, deduplicates URLs, and flags already-tracked roles", () => {
    const strong = makeJob({
      externalId: "remotive:strong",
      company: "MatchCo",
      role: "Senior React Engineer",
      url: "https://matchco.example/jobs/1/",
      tags: ["TypeScript", "React", "Next.js"],
      searchText: "TypeScript React Next.js PostgreSQL",
    });
    const duplicateStrong = makeJob({
      externalId: "himalayas:dup",
      source: "himalayas",
      company: "MatchCo",
      role: "Senior React Engineer",
      url: "https://matchco.example/jobs/1",
    });
    const weak = makeJob({
      externalId: "remotive:weak",
      company: "OtherCo",
      role: "Account Executive",
      url: "https://otherco.example/jobs/2",
      tags: ["Sales"],
      searchText: "Enterprise SaaS sales quota",
    });

    const ranked = rankDiscoveredJobs(
      [weak, strong, duplicateStrong],
      {
        headline: "React Engineer",
        skills: ["TypeScript", "React", "Next.js", "PostgreSQL"],
      },
      [
        {
          id: "tracked_1",
          company: "MatchCo",
          role: "Senior React Engineer",
          url: "https://matchco.example/jobs/1",
        },
      ],
      { now: NOW }
    );

    expect(ranked).toHaveLength(2);
    expect(ranked[0]?.company).toBe("MatchCo");
    expect(ranked[0]?.trackedApplicationId).toBe("tracked_1");
    expect(ranked[1]?.company).toBe("OtherCo");
    expect(ranked[1]?.trackedApplicationId).toBeNull();
    expect(ranked[0]!.matchScore).toBeGreaterThan(ranked[1]!.matchScore);
  });

  it("filters jobs by US cities, metro aliases, United States, and Remote", () => {
    const sfJob = { location: "San Francisco, CA (Hybrid)", remote: false };
    const bayAreaJob = { location: "South San Francisco, CA", remote: false };
    const nycJob = { location: "Brooklyn, NY", remote: false };
    const usRemoteJob = { location: "Remote - US", remote: true };
    const ausRemoteJob = { location: "Remote (Australia)", remote: true };
    const berlinJob = { location: "Berlin, Germany", remote: false };

    expect(jobMatchesLocation(sfJob, "")).toBe(true);
    expect(jobMatchesLocation(sfJob, "San Francisco, CA")).toBe(true);
    expect(jobMatchesLocation(bayAreaJob, "San Francisco, CA")).toBe(true);
    expect(jobMatchesLocation(nycJob, "New York, NY")).toBe(true);
    expect(jobMatchesLocation(sfJob, "New York, NY")).toBe(false);

    expect(jobMatchesLocation(usRemoteJob, "United States")).toBe(true);
    expect(jobMatchesLocation(sfJob, "United States")).toBe(true);
    expect(jobMatchesLocation(ausRemoteJob, "United States")).toBe(false);
    expect(jobMatchesLocation(berlinJob, "United States")).toBe(false);

    expect(jobMatchesLocation(usRemoteJob, "Remote")).toBe(true);
    expect(jobMatchesLocation(sfJob, "Remote")).toBe(false);
  });
});

describe("saveDiscoveredJob server action", () => {
  beforeEach(() => {
    mockUserId.mockImplementation(async () => USER_A);
  });

  it("saves a job once for the current user, avoids duplicates, and isolates users", async () => {
    const first = await saveDiscoveredJob({
      company: "Stripe",
      role: "Frontend Engineer",
      url: "https://boards.greenhouse.io/stripe/jobs/123",
      status: "APPLIED",
      note: "90% match",
    });

    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.alreadyExists).toBe(false);
    }

    const dup = await saveDiscoveredJob({
      company: "Stripe",
      role: "Frontend Engineer",
      url: "https://boards.greenhouse.io/stripe/jobs/123/",
      status: "WISHLIST",
    });
    expect(dup.ok).toBe(true);
    if (dup.ok && first.ok) {
      expect(dup.alreadyExists).toBe(true);
      expect(dup.id).toBe(first.id);
    }

    const stored = await prisma.application.findMany({ where: { userId: USER_A } });
    expect(stored).toHaveLength(1);
    expect(stored[0]?.status).toBe("APPLIED");
    expect(stored[0]?.followUpAt).toBeInstanceOf(Date);

    // User B can save the same public posting independently.
    mockUserId.mockImplementation(async () => USER_B);
    const asB = await saveDiscoveredJob({
      company: "Stripe",
      role: "Frontend Engineer",
      url: "https://boards.greenhouse.io/stripe/jobs/123",
      status: "WISHLIST",
    });
    expect(asB.ok).toBe(true);
    if (asB.ok) {
      expect(asB.alreadyExists).toBe(false);
    }
    expect(await prisma.application.count()).toBe(2);
  });
});
