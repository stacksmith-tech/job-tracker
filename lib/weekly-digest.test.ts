import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { maxDuration as weeklyRadarMaxDuration } from "@/app/api/cron/weekly-radar/route";
import { prisma } from "@/lib/db";
import {
  formatIsoWeek,
  renderWeeklyRadarDigestEmail,
  sendWeeklyRadarDigestEmail,
  weeklyRadarIdempotencyKey,
} from "@/lib/email";
import {
  addDays,
  type RadarApplicationInput,
} from "@/lib/pipeline-radar";
import {
  buildWeeklyDigestSummary,
  cleanupExpiredAuthRecords,
  isDigestDueForProfile,
  verifyCronBearerToken,
} from "@/lib/weekly-digest";
import { proxy } from "@/proxy";

const NOW = new Date("2026-11-23T14:00:00.000Z"); // Monday 14:00 UTC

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
    interviewAt: null,
    interviewRound: null,
    location: null,
    ...overrides,
  };
}

describe("weekly digest summary and cooldown", () => {
  it("reports zero actionable items when pipeline is quiet or empty", () => {
    const summary = buildWeeklyDigestSummary(
      [
        makeApp({ id: "fresh", followUpAt: addDays(NOW, 5) }),
        makeApp({ id: "rejected", status: "REJECTED", appliedAt: addDays(NOW, -30) }),
        makeApp({ id: "archived", archivedAt: addDays(NOW, -1), appliedAt: addDays(NOW, -30) }),
      ],
      NOW
    );

    expect(summary.actionableCount).toBe(0);
    expect(summary.activeTotal).toBe(1);
    expect(summary.upcomingInterviews).toHaveLength(0);
    expect(summary.overdue).toHaveLength(0);
    expect(summary.dueToday).toHaveLength(0);
    expect(summary.stale).toHaveLength(0);
  });

  it("collects upcoming interviews, overdue, dueToday, and stale items", () => {
    const summary = buildWeeklyDigestSummary(
      [
        makeApp({
          id: "interview_later",
          company: "Globex",
          role: "Staff Engineer",
          status: "INTERVIEW",
          interviewAt: addDays(NOW, 4),
          interviewRound: "System Design",
          location: "Remote",
          followUpAt: addDays(NOW, 6),
        }),
        makeApp({
          id: "interview_sooner",
          company: "Acme",
          role: "Senior Engineer",
          status: "INTERVIEW",
          interviewAt: addDays(NOW, 1),
          interviewRound: "Technical",
          followUpAt: addDays(NOW, 5),
        }),
        makeApp({
          id: "overdue_1",
          company: "Initech",
          role: "Backend Engineer",
          followUpAt: addDays(NOW, -3),
        }),
        makeApp({
          id: "today_1",
          company: "Hooli",
          role: "Platform Engineer",
          followUpAt: new Date("2026-11-23T18:00:00.000Z"),
        }),
        makeApp({
          id: "stale_1",
          company: "Umbrella",
          role: "Full-Stack Engineer",
          appliedAt: addDays(NOW, -12),
          followUpAt: null,
        }),
      ],
      NOW
    );

    expect(summary.upcomingInterviews.map((i) => i.company)).toEqual([
      "Acme",
      "Globex",
    ]);
    expect(summary.overdue.map((i) => i.company)).toEqual(["Initech"]);
    expect(summary.dueToday.map((i) => i.company)).toEqual(["Hooli"]);
    expect(summary.stale.map((i) => i.company)).toEqual(["Umbrella"]);
    expect(summary.actionableCount).toBe(5);
    expect(summary.activeTotal).toBe(5);
  });

  it("enforces the 6-day cooldown window", () => {
    expect(isDigestDueForProfile(null, NOW)).toBe(true);
    expect(isDigestDueForProfile(undefined, NOW)).toBe(true);
    expect(isDigestDueForProfile(addDays(NOW, -3), NOW)).toBe(false);
    expect(isDigestDueForProfile(addDays(NOW, -6), NOW)).toBe(false);
    expect(
      isDigestDueForProfile(new Date(addDays(NOW, -6).getTime() - 1000), NOW)
    ).toBe(true);
    expect(isDigestDueForProfile(addDays(NOW, -7), NOW)).toBe(true);
  });
});

describe("cron bearer token verification", () => {
  it("accepts exact Bearer token match", () => {
    expect(
      verifyCronBearerToken("Bearer super-secret-token", "super-secret-token", "production")
    ).toEqual({ ok: true });
    expect(
      verifyCronBearerToken("bearer super-secret-token", "super-secret-token", "development")
    ).toEqual({ ok: true });
  });

  it("rejects missing, malformed, or mismatched tokens with 401", () => {
    expect(verifyCronBearerToken(null, "secret-123", "production")).toMatchObject({
      ok: false,
      status: 401,
    });
    expect(verifyCronBearerToken("Basic abc", "secret-123", "production")).toMatchObject({
      ok: false,
      status: 401,
    });
    expect(verifyCronBearerToken("Bearer short", "much-longer-secret", "production")).toMatchObject({
      ok: false,
      status: 401,
    });
    expect(verifyCronBearerToken("Bearer wrong-secret", "secret-123", "production")).toMatchObject({
      ok: false,
      status: 401,
    });
  });

  it("returns 503 in production and 401 in non-production when CRON_SECRET is unset", () => {
    expect(
      verifyCronBearerToken("Bearer anything", undefined, "production")
    ).toMatchObject({
      ok: false,
      status: 503,
    });
    expect(
      verifyCronBearerToken("Bearer anything", "   ", "production")
    ).toMatchObject({
      ok: false,
      status: 503,
    });
    expect(
      verifyCronBearerToken("Bearer anything", undefined, "development")
    ).toMatchObject({
      ok: false,
      status: 401,
    });
  });

  it("allows /api/cron/weekly-radar through proxy without session cookies", () => {
    const res = proxy(
      new NextRequest("https://app.example/api/cron/weekly-radar")
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
  });
});

describe("weekly radar digest email rendering and delivery", () => {
  const originalResendKey = process.env.RESEND_API_KEY;
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalResendKey === undefined) {
      delete process.env.RESEND_API_KEY;
    } else {
      process.env.RESEND_API_KEY = originalResendKey;
    }
    vi.stubEnv("NODE_ENV", originalNodeEnv ?? "test");
  });

  it("HTML-escapes user-controlled values and includes radar + settings links", () => {
    const summary = buildWeeklyDigestSummary(
      [
        makeApp({
          id: "xss_1",
          company: `<script>alert("xss")</script> & Co's`,
          role: `Engineer <img src=x onerror=alert(1)>`,
          status: "INTERVIEW",
          interviewAt: addDays(NOW, 2),
          interviewRound: `<b>Final</b>`,
          location: `"Remote" & NYC`,
          followUpAt: addDays(NOW, -2),
        }),
      ],
      NOW
    );

    const rendered = renderWeeklyRadarDigestEmail({
      to: "ada@example.com",
      name: `Ada <O'Connor>`,
      appUrl: "https://tracker.example.com/",
      summary,
    });

    expect(rendered.subject).toContain("1 upcoming interview");
    expect(rendered.html).not.toContain("<script>");
    expect(rendered.html).not.toContain("<img ");
    expect(rendered.html).not.toContain("<b>Final</b>");
    expect(rendered.html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; Co&#39;s");
    expect(rendered.html).toContain("Ada &lt;O&#39;Connor&gt;");
    expect(rendered.html).toContain("https://tracker.example.com/applications/radar");
    expect(rendered.html).toContain("https://tracker.example.com/settings/profile");
    expect(rendered.text).toContain("https://tracker.example.com/applications/radar");
    expect(rendered.text).toContain("UPCOMING INTERVIEWS (1)");
    expect(rendered.text).toContain("FOLLOW-UPS DUE (1)");
  });

  it("logs cleanly in non-production when RESEND_API_KEY is unset", async () => {
    delete process.env.RESEND_API_KEY;
    vi.stubEnv("NODE_ENV", "development");
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    const summary = buildWeeklyDigestSummary(
      [makeApp({ followUpAt: addDays(NOW, -1) })],
      NOW
    );
    const result = await sendWeeklyRadarDigestEmail({
      to: "dev@example.com",
      name: "Dev",
      appUrl: "http://localhost:3000",
      summary,
    });

    expect(result).toEqual({ ok: true, mode: "console" });
    expect(infoSpy).toHaveBeenCalledTimes(1);
  });

  it("sends via Resend API with Idempotency-Key header when RESEND_API_KEY is configured", async () => {
    process.env.RESEND_API_KEY = "re_test_123";
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "email_1" }), { status: 200 }));

    const summary = buildWeeklyDigestSummary(
      [makeApp({ followUpAt: addDays(NOW, -1) })],
      NOW
    );
    const idempotencyKey = weeklyRadarIdempotencyKey("user_A", NOW);
    const result = await sendWeeklyRadarDigestEmail({
      to: "user@example.com",
      name: "Ada",
      appUrl: "https://tracker.example.com",
      summary,
      idempotencyKey,
    });

    expect(result).toEqual({ ok: true, mode: "resend" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://api.resend.com/emails");
    const requestInit = fetchMock.mock.calls[0]?.[1];
    expect((requestInit?.headers as Record<string, string>)["Idempotency-Key"]).toBe(
      "weekly-radar/user_A/2026-W48"
    );
  });

  it("exports maxDuration = 60 on cron route and builds stable ISO-week idempotency keys", () => {
    expect(weeklyRadarMaxDuration).toBe(60);
    expect(formatIsoWeek(new Date("2026-11-23T14:00:00.000Z"))).toBe("2026-W48");
    expect(formatIsoWeek(new Date("2026-11-29T23:59:59.000Z"))).toBe("2026-W48");
    expect(formatIsoWeek(new Date("2026-11-30T00:00:00.000Z"))).toBe("2026-W49");
    expect(formatIsoWeek(new Date("2025-12-29T12:00:00.000Z"))).toBe("2026-W01");
    expect(weeklyRadarIdempotencyKey("user_42", new Date("2026-11-23T14:00:00.000Z"))).toBe(
      "weekly-radar/user_42/2026-W48"
    );
  });

  it("piggybacks best-effort cleanup of expired sessions and expired/used reset tokens", async () => {
    const user = await prisma.user.create({
      data: {
        email: "cleanup-test@example.com",
        passwordHash: "scrypt$test$hash",
      },
    });

    await prisma.session.createMany({
      data: [
        {
          userId: user.id,
          tokenHash: "sess_expired",
          expiresAt: addDays(NOW, -1),
        },
        {
          userId: user.id,
          tokenHash: "sess_active",
          expiresAt: addDays(NOW, 7),
        },
      ],
    });

    await prisma.passwordResetToken.createMany({
      data: [
        {
          userId: user.id,
          tokenHash: "tok_expired",
          expiresAt: addDays(NOW, -1),
          usedAt: null,
        },
        {
          userId: user.id,
          tokenHash: "tok_used",
          expiresAt: addDays(NOW, 1),
          usedAt: addDays(NOW, -1),
        },
        {
          userId: user.id,
          tokenHash: "tok_active",
          expiresAt: addDays(NOW, 1),
          usedAt: null,
        },
      ],
    });

    const cleaned = await cleanupExpiredAuthRecords(NOW);
    expect(cleaned).toEqual({ deletedSessions: 1, deletedResetTokens: 2 });

    const remainingSessions = await prisma.session.findMany({
      where: { userId: user.id },
      select: { tokenHash: true },
    });
    expect(remainingSessions.map((s) => s.tokenHash)).toEqual(["sess_active"]);

    const remainingTokens = await prisma.passwordResetToken.findMany({
      where: { userId: user.id },
      select: { tokenHash: true },
    });
    expect(remainingTokens.map((t) => t.tokenHash)).toEqual(["tok_active"]);

    // Best-effort: swallows DB errors without throwing
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failingDb = {
      session: {
        deleteMany: vi.fn().mockRejectedValueOnce(new Error("db down")),
      },
      passwordResetToken: {
        deleteMany: vi.fn().mockResolvedValueOnce({ count: 0 }),
      },
    };
    await expect(
      cleanupExpiredAuthRecords(NOW, failingDb as never)
    ).resolves.toEqual({
      deletedSessions: 0,
      deletedResetTokens: 0,
    });
  });
});
