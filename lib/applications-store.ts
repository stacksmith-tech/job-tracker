import type { ApplicationStatus, WorkMode } from "@prisma/client";
import { resolveAppliedAt } from "@/lib/application-status";
import { prisma } from "@/lib/db";
import {
  defaultFollowUpDate,
  resolveFollowUpOnStatusChange,
} from "@/lib/pipeline-radar";

export type ApplicationWriteData = {
  company: string;
  role: string;
  url: string | null;
  notes?: string | null;
  status: ApplicationStatus;
  appliedAt: Date | null;
  resumeId?: string | null;
  location?: string | null;
  workMode?: WorkMode | null;
  salaryRange?: string | null;
  interviewAt?: Date | null;
  interviewRound?: string | null;
};

export async function createApplicationRecord(
  userId: string,
  data: ApplicationWriteData
) {
  const appliedAt = resolveAppliedAt(data.status, data.appliedAt);
  const followUpAt = defaultFollowUpDate(data.status, appliedAt ?? new Date());
  return prisma.application.create({
    data: {
      ...data,
      notes: data.notes ?? null,
      appliedAt,
      followUpAt,
      userId,
    },
  });
}

export async function listApplicationRecords(
  userId: string,
  options?: { archived?: boolean }
) {
  return prisma.application.findMany({
    where: {
      userId,
      archivedAt: options?.archived ? { not: null } : null,
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function updateApplicationRecord(
  userId: string,
  id: string,
  data: ApplicationWriteData
) {
  const existing = await prisma.application.findFirst({
    where: { id, userId },
    select: {
      id: true,
      status: true,
      appliedAt: true,
      followUpAt: true,
      notes: true,
    },
  });
  if (!existing) return null;

  const statusChanged = data.status !== existing.status;
  const appliedAt = statusChanged
    ? resolveAppliedAt(data.status, data.appliedAt, existing.appliedAt)
    : data.appliedAt;
  const followUpAt = statusChanged
    ? resolveFollowUpOnStatusChange(data.status, existing.followUpAt)
    : existing.followUpAt;
  const notes = data.notes === undefined ? existing.notes : data.notes;

  return prisma.application.update({
    where: { id: existing.id },
    data: {
      ...data,
      notes,
      appliedAt,
      followUpAt,
    },
  });
}

export async function deleteApplicationRecord(userId: string, id: string) {
  return prisma.application.deleteMany({
    where: { id, userId },
  });
}

export async function updateApplicationStatusRecord(
  userId: string,
  id: string,
  status: ApplicationStatus
) {
  const existing = await prisma.application.findFirst({
    where: { id, userId },
    select: { id: true, appliedAt: true, followUpAt: true },
  });
  if (!existing) {
    return { count: 0 };
  }

  await prisma.application.update({
    where: { id: existing.id },
    data: {
      status,
      appliedAt: resolveAppliedAt(status, null, existing.appliedAt),
      followUpAt: resolveFollowUpOnStatusChange(status, existing.followUpAt),
    },
  });
  return { count: 1 };
}

export async function findApplicationForUser(userId: string, id: string) {
  return prisma.application.findFirst({
    where: { id, userId },
  });
}

export async function setApplicationArchivedRecord(
  userId: string,
  id: string,
  archived: boolean
) {
  const existing = await prisma.application.findFirst({
    where: { id, userId },
    select: { id: true },
  });
  if (!existing) {
    return { count: 0 };
  }

  await prisma.application.update({
    where: { id: existing.id },
    data: { archivedAt: archived ? new Date() : null },
  });
  return { count: 1 };
}

export type ImportRowResult = {
  created: number;
  updated: number;
  skipped: number;
  errors: { row: number; reason: string }[];
};

export async function importValidatedRows(
  userId: string,
  rows: Array<{
    row: number;
    id: string;
    data: Omit<ApplicationWriteData, "resumeId">;
  }>
): Promise<ImportRowResult> {
  const errors: ImportRowResult["errors"] = [];
  let created = 0;
  let updated = 0;
  let skipped = 0;

  const candidateIds = Array.from(
    new Set(rows.map((item) => item.id).filter(Boolean))
  );

  await prisma.$transaction(async (tx) => {
    const existingById = new Map<
      string,
      { id: string; userId: string; appliedAt: Date | null }
    >();

    if (candidateIds.length > 0) {
      const existingRows = await tx.application.findMany({
        where: { id: { in: candidateIds } },
        select: { id: true, userId: true, appliedAt: true },
      });
      for (const row of existingRows) {
        existingById.set(row.id, row);
      }
    }

    for (const item of rows) {
      const appliedAt = resolveAppliedAt(item.data.status, item.data.appliedAt);

      if (!item.id) {
        const followUpAt = defaultFollowUpDate(
          item.data.status,
          appliedAt ?? new Date()
        );
        await tx.application.create({
          data: { ...item.data, appliedAt, followUpAt, userId },
        });
        created += 1;
        continue;
      }

      const existing = existingById.get(item.id);

      if (existing && existing.userId !== userId) {
        skipped += 1;
        errors.push({
          row: item.row,
          reason: "id belongs to another user.",
        });
        continue;
      }

      if (existing) {
        const nextAppliedAt = resolveAppliedAt(
          item.data.status,
          item.data.appliedAt,
          existing.appliedAt
        );
        await tx.application.update({
          where: { id: existing.id },
          data: {
            ...item.data,
            appliedAt: nextAppliedAt,
          },
        });
        existing.appliedAt = nextAppliedAt;
        updated += 1;
        continue;
      }

      const followUpAt = defaultFollowUpDate(
        item.data.status,
        appliedAt ?? new Date()
      );
      await tx.application.create({
        data: { ...item.data, appliedAt, followUpAt, userId },
      });
      created += 1;
    }
  });

  return { created, updated, skipped, errors };
}
