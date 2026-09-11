import type { ApplicationStatus, Prisma } from "@prisma/client";
import { statusImpliesApplied } from "@/lib/application-status";
import { prisma } from "@/lib/db";

export type ApplicationWriteData = {
  company: string;
  role: string;
  url: string | null;
  notes: string | null;
  status: ApplicationStatus;
  appliedAt: Date | null;
  resumeId?: string | null;
};

export async function createApplicationRecord(
  userId: string,
  data: ApplicationWriteData
) {
  return prisma.application.create({
    data: { ...data, userId },
  });
}

export async function listApplicationRecords(userId: string) {
  return prisma.application.findMany({
    where: { userId },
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
    select: { id: true },
  });
  if (!existing) return null;
  return prisma.application.update({
    where: { id: existing.id },
    data,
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
    select: { id: true, appliedAt: true },
  });
  if (!existing) {
    return { count: 0 };
  }

  const data: Prisma.ApplicationUpdateInput = { status };
  if (statusImpliesApplied(status) && !existing.appliedAt) {
    data.appliedAt = new Date();
  }

  await prisma.application.update({
    where: { id: existing.id },
    data,
  });
  return { count: 1 };
}

export async function findApplicationForUser(userId: string, id: string) {
  return prisma.application.findFirst({
    where: { id, userId },
  });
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

  await prisma.$transaction(async (tx) => {
    for (const item of rows) {
      if (!item.id) {
        await tx.application.create({
          data: { ...item.data, userId },
        });
        created += 1;
        continue;
      }

      const existing = await tx.application.findUnique({
        where: { id: item.id },
        select: { id: true, userId: true },
      });

      if (existing && existing.userId !== userId) {
        skipped += 1;
        errors.push({
          row: item.row,
          reason: "id belongs to another user.",
        });
        continue;
      }

      if (existing) {
        await tx.application.update({
          where: { id: existing.id },
          data: item.data,
        });
        updated += 1;
        continue;
      }

      await tx.application.create({
        data: { ...item.data, userId },
      });
      created += 1;
    }
  });

  return { created, updated, skipped, errors };
}
