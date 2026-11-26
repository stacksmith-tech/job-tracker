import { APPLICATION_CSV_COLUMNS, toCsv } from "@/lib/csv";
import { prisma } from "@/lib/db";

export async function loadApplicationsCsv(userId: string) {
  const applications = await prisma.application.findMany({
    where: { userId, archivedAt: null },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      company: true,
      role: true,
      url: true,
      status: true,
      notes: true,
      appliedAt: true,
      createdAt: true,
      updatedAt: true,
      timelineNotes: {
        orderBy: { createdAt: "asc" },
        select: { body: true },
      },
    },
  });

  const header = [...APPLICATION_CSV_COLUMNS];
  const body = applications.map((application) => [
    application.id,
    application.company,
    application.role,
    application.url,
    application.status,
    [application.notes, ...application.timelineNotes.map((note) => note.body)]
      .filter(Boolean)
      .join("\n\n") || null,
    application.appliedAt,
    application.createdAt,
    application.updatedAt,
  ]);

  return "\uFEFF" + toCsv([header, ...body]);
}

export function applicationsCsvFilename(now = new Date()) {
  const stamp = now.toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return `applications-${stamp}.csv`;
}

export function applicationsCsvHeaders(filename: string) {
  return {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "no-store, no-cache, must-revalidate",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
  };
}
