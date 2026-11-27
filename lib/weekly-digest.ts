import { createHash, timingSafeEqual } from "crypto";
import { prisma } from "@/lib/db";
import {
  resolveAppOriginFrom,
  sendWeeklyRadarDigestEmail,
  weeklyRadarIdempotencyKey,
  type WeeklyRadarDigestSummary,
} from "@/lib/email";
import {
  classifyPipelineRadar,
  MS_PER_DAY,
  type RadarApplicationInput,
} from "@/lib/pipeline-radar";

export const DIGEST_COOLDOWN_DAYS = 6;
export const DIGEST_COOLDOWN_MS = DIGEST_COOLDOWN_DAYS * MS_PER_DAY;

export type WeeklyDigestRunResult = {
  sent: number;
  skipped: number;
  errors: number;
};

export type CronAuthResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; error: string };

function sha256Digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export function verifyCronBearerToken(
  authorizationHeader: string | null | undefined,
  cronSecret: string | undefined,
  nodeEnv: string | undefined = process.env.NODE_ENV
): CronAuthResult {
  const expectedSecret = cronSecret?.trim() ?? "";
  if (!expectedSecret) {
    if (nodeEnv === "production") {
      return {
        ok: false,
        status: 503,
        error: "CRON_SECRET is not configured.",
      };
    }
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const header = authorizationHeader?.trim() ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  const providedToken = match?.[1]?.trim() ?? "";
  if (!providedToken) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const matches = timingSafeEqual(
    sha256Digest(providedToken),
    sha256Digest(expectedSecret)
  );
  if (!matches) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  return { ok: true };
}

export function isDigestDueForProfile(
  lastDigestSentAt: Date | null | undefined,
  now: Date = new Date()
): boolean {
  if (!lastDigestSentAt) return true;
  return now.getTime() - lastDigestSentAt.getTime() > DIGEST_COOLDOWN_MS;
}

export function buildWeeklyDigestSummary(
  applications: RadarApplicationInput[],
  now: Date = new Date()
): WeeklyRadarDigestSummary {
  const classified = classifyPipelineRadar(applications, now);
  const activeTotal = applications.filter(
    (app) => !app.archivedAt && app.status !== "REJECTED"
  ).length;

  return {
    upcomingInterviews: classified.upcomingInterviews.map((item) => ({
      id: item.application.id,
      company: item.application.company,
      role: item.application.role,
      interviewAt: item.interviewAt,
      interviewRound: item.interviewRound,
      location: item.location,
    })),
    overdue: classified.overdue.map(({ application, evaluation }) => ({
      id: application.id,
      company: application.company,
      role: application.role,
      status: application.status,
      reason: evaluation.reason ?? "Follow-up overdue",
    })),
    dueToday: classified.dueToday.map(({ application, evaluation }) => ({
      id: application.id,
      company: application.company,
      role: application.role,
      status: application.status,
      reason: evaluation.reason ?? "Follow-up due today",
    })),
    stale: classified.stale.map(({ application, evaluation }) => ({
      id: application.id,
      company: application.company,
      role: application.role,
      status: application.status,
      reason:
        evaluation.reason ?? `No activity in ${evaluation.daysSinceTouch}d`,
    })),
    actionableCount: classified.actionableCount,
    activeTotal,
  };
}

type AuthCleanupDb = {
  session: {
    deleteMany: typeof prisma.session.deleteMany;
  };
  passwordResetToken: {
    deleteMany: typeof prisma.passwordResetToken.deleteMany;
  };
};

export async function cleanupExpiredAuthRecords(
  now: Date = new Date(),
  db: AuthCleanupDb = prisma
): Promise<{ deletedSessions: number; deletedResetTokens: number }> {
  try {
    const [sessions, resetTokens] = await Promise.all([
      db.session.deleteMany({
        where: { expiresAt: { lt: now } },
      }),
      db.passwordResetToken.deleteMany({
        where: {
          OR: [{ expiresAt: { lt: now } }, { usedAt: { not: null } }],
        },
      }),
    ]);
    return {
      deletedSessions: sessions.count,
      deletedResetTokens: resetTokens.count,
    };
  } catch (error) {
    console.error(
      "[weekly-digest] Best-effort auth cleanup failed",
      error instanceof Error ? error.name : "error"
    );
    return { deletedSessions: 0, deletedResetTokens: 0 };
  }
}

export async function runWeeklyRadarDigest(
  now: Date = new Date(),
  options?: { appUrl?: string }
): Promise<WeeklyDigestRunResult> {
  await cleanupExpiredAuthRecords(now);

  const cutoff = new Date(now.getTime() - DIGEST_COOLDOWN_MS);
  const profiles = await prisma.profile.findMany({
    where: {
      weeklyDigestOptIn: true,
      OR: [
        { lastDigestSentAt: null },
        { lastDigestSentAt: { lt: cutoff } },
      ],
    },
    select: {
      id: true,
      userId: true,
      fullName: true,
      email: true,
      lastDigestSentAt: true,
    },
  });

  if (profiles.length === 0) {
    return { sent: 0, skipped: 0, errors: 0 };
  }

  const userIds = profiles.map((p) => p.userId);
  const [users, applications] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, email: true, name: true },
    }),
    prisma.application.findMany({
      where: {
        userId: { in: userIds },
        archivedAt: null,
        status: { not: "REJECTED" },
      },
      select: {
        id: true,
        userId: true,
        company: true,
        role: true,
        url: true,
        status: true,
        location: true,
        interviewAt: true,
        interviewRound: true,
        appliedAt: true,
        followUpAt: true,
        lastFollowedUpAt: true,
        archivedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
  ]);

  const userById = new Map(users.map((u) => [u.id, u]));
  const appsByUser = new Map<string, RadarApplicationInput[]>();
  for (const app of applications) {
    const list = appsByUser.get(app.userId) ?? [];
    list.push(app);
    appsByUser.set(app.userId, list);
  }

  const appUrl =
    options?.appUrl?.trim() || resolveAppOriginFrom({ env: process.env });

  let sent = 0;
  let skipped = 0;
  let errors = 0;

  for (const profile of profiles) {
    if (!isDigestDueForProfile(profile.lastDigestSentAt, now)) {
      skipped += 1;
      continue;
    }

    const user = userById.get(profile.userId);
    const recipient = profile.email?.trim() || user?.email?.trim() || "";
    if (!recipient) {
      skipped += 1;
      continue;
    }

    const userApps = appsByUser.get(profile.userId) ?? [];
    const summary = buildWeeklyDigestSummary(userApps, now);
    if (summary.actionableCount === 0) {
      skipped += 1;
      continue;
    }

    try {
      const result = await sendWeeklyRadarDigestEmail({
        to: recipient,
        name: profile.fullName?.trim() || user?.name?.trim() || null,
        appUrl,
        summary,
        idempotencyKey: weeklyRadarIdempotencyKey(profile.userId, now),
      });

      if (!result.ok) {
        errors += 1;
        continue;
      }

      await prisma.profile.update({
        where: { id: profile.id },
        data: { lastDigestSentAt: now },
      });
      sent += 1;
    } catch (error) {
      console.error(
        "[weekly-digest] Failed processing digest for profile",
        profile.id,
        error instanceof Error ? error.name : "error"
      );
      errors += 1;
    }
  }

  return { sent, skipped, errors };
}
