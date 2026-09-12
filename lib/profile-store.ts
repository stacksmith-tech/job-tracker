import { prisma } from "@/lib/db";
import type { ParsedProfile } from "@/lib/resume-profile";

export type ProfileWriteData = ParsedProfile;

export async function findProfileForUser(userId: string) {
  return prisma.profile.findUnique({
    where: { userId },
  });
}

export async function upsertProfileRecord(
  userId: string,
  data: ProfileWriteData
) {
  return prisma.profile.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data,
  });
}
