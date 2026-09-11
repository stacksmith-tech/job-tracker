import type { ApplicationStatus, Prisma } from "@prisma/client";
import { isApplicationStatus } from "@/lib/application-status";

function firstString(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function parseApplicationListQuery(searchParams: {
  q?: string | string[];
  status?: string | string[];
}) {
  const q = firstString(searchParams.q)?.trim() ?? "";
  const statusRaw = firstString(searchParams.status)?.trim() ?? "";
  const status = isApplicationStatus(statusRaw) ? statusRaw : undefined;

  return { q, status };
}

export function applicationListWhere(
  userId: string,
  q: string,
  status?: ApplicationStatus
): Prisma.ApplicationWhereInput {
  const where: Prisma.ApplicationWhereInput = { userId };

  if (status) {
    where.status = status;
  }

  if (q) {
    where.OR = [
      { company: { contains: q, mode: "insensitive" } },
      { role: { contains: q, mode: "insensitive" } },
      { notes: { contains: q, mode: "insensitive" } },
    ];
  }

  return where;
}
