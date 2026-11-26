import { prisma } from "@/lib/db";

export const MAX_RESUMES_PER_USER = 5;

export async function listUserResumes(userId: string) {
  return prisma.resume.findMany({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
  });
}

export async function getDefaultResume(userId: string) {
  return prisma.resume.findFirst({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
  });
}

export async function getResumeForUser(
  userId: string,
  resumeId?: string | null
) {
  const trimmedId = resumeId?.trim();
  if (trimmedId) {
    return prisma.resume.findFirst({
      where: { id: trimmedId, userId },
    });
  }
  return getDefaultResume(userId);
}
