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
  return prisma.$transaction(async (tx) => {
    const application = await tx.application.findFirst({
      where: { id: applicationId, userId },
      select: { id: true, notes: true, createdAt: true },
    });
    if (!application) return null;

    const blob = application.notes?.trim();
    if (!blob) return application;

    const existing = await tx.applicationNote.count({
      where: { applicationId: application.id, userId },
    });
    if (existing > 0) return application;

    // Atomically claim the legacy notes blob so concurrent requests cannot duplicate the note.
    const claimed = await tx.application.updateMany({
      where: {
        id: application.id,
        userId,
        notes: application.notes,
      },
      data: { notes: null },
    });
    if (claimed.count === 0) return application;

    await tx.applicationNote.create({
      data: {
        applicationId: application.id,
        userId,
        body: blob,
        createdAt: application.createdAt,
      },
    });

    return application;
  });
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
  noteId: string,
  applicationId?: string
) {
  return prisma.applicationNote.deleteMany({
    where: applicationId
      ? { id: noteId, userId, applicationId }
      : { id: noteId, userId },
  });
}
