import type { ApplicationStatus, Prisma } from "@prisma/client";
import { isApplicationStatus } from "@/lib/application-status";

function firstString(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function parseApplicationListQuery(searchParams: {
  q?: string | string[];
  status?: string | string[];
  archived?: string | string[];
}) {
  const q = firstString(searchParams.q)?.trim() ?? "";
  const statusRaw = firstString(searchParams.status)?.trim() ?? "";
  const status = isApplicationStatus(statusRaw) ? statusRaw : undefined;
  const archived = firstString(searchParams.archived)?.trim() === "1";

  return { q, status, archived };
}

export function applicationListWhere(
  userId: string,
  q: string,
  status?: ApplicationStatus,
  archived = false
): Prisma.ApplicationWhereInput {
  const where: Prisma.ApplicationWhereInput = {
    userId,
    archivedAt: archived ? { not: null } : null,
  };

  if (status) {
    where.status = status;
  }

  if (q) {
    where.OR = [
      { company: { contains: q, mode: "insensitive" } },
      { role: { contains: q, mode: "insensitive" } },
      { notes: { contains: q, mode: "insensitive" } },
      {
        timelineNotes: {
          some: { body: { contains: q, mode: "insensitive" } },
        },
      },
    ];
  }

  return where;
}

export function applicationsHref(
  path: "/applications" | "/applications/board",
  options: { q?: string; status?: ApplicationStatus; archived?: boolean } = {}
) {
  const params = new URLSearchParams();
  if (options.archived) params.set("archived", "1");
  if (options.q) params.set("q", options.q);
  if (options.status) params.set("status", options.status);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
