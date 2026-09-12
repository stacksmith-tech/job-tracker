import { prisma } from "@/lib/db";

export const MAX_NOTE_CHARS = 4000;

export async function listApplicationNotes(
  userId: string,
  applicationId: string
) {
  const application = await prisma.application.findFirst({
    where: { id: applicationId, userId },
    select: { id: true },
  });
  if (!application) return null;

  return prisma.applicationNote.findMany({
    where: { applicationId: application.id, userId },
    orderBy: { createdAt: "desc" },
  });
}

export async function migrateLegacyNotes(
  userId: string,
  applicationId: string
) {
  const application = await prisma.application.findFirst({
    where: { id: applicationId, userId },
    select: { id: true, notes: true, createdAt: true },
  });
  if (!application) return null;

  const blob = application.notes?.trim();
  if (!blob) return application;

  const existing = await prisma.applicationNote.count({
    where: { applicationId: application.id, userId },
  });
  if (existing > 0) return application;

  await prisma.$transaction([
    prisma.applicationNote.create({
      data: {
        applicationId: application.id,
        userId,
        body: blob,
        createdAt: application.createdAt,
      },
    }),
    prisma.application.update({
      where: { id: application.id },
      data: { notes: null },
    }),
  ]);

  return application;
}

export async function createApplicationNoteRecord(
  userId: string,
  applicationId: string,
  body: string
) {
  const application = await prisma.application.findFirst({
    where: { id: applicationId, userId },
    select: { id: true },
  });
  if (!application) return null;

  return prisma.applicationNote.create({
    data: {
      applicationId: application.id,
      userId,
      body,
    },
  });
}

export async function deleteApplicationNoteRecord(
  userId: string,
  noteId: string
) {
  return prisma.applicationNote.deleteMany({
    where: { id: noteId, userId },
  });
}
