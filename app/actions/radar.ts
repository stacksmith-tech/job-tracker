"use server";

import { revalidatePath } from "next/cache";
import { requireUserId } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { addDays, defaultFollowUpDate } from "@/lib/pipeline-radar";

function revalidateRadarViews(id?: string) {
  revalidatePath("/applications");
  revalidatePath("/applications/board");
  revalidatePath("/applications/radar");
  revalidatePath("/applications/analytics");
  if (id) {
    revalidatePath(`/applications/${id}`);
  }
}

export async function markFollowedUp(id: string) {
  const userId = await requireUserId();
  const existing = await prisma.application.findFirst({
    where: { id, userId },
    select: { id: true, status: true },
  });
  if (!existing) {
    throw new Error("Application not found.");
  }

  const now = new Date();
  const nextFollowUpAt = defaultFollowUpDate(existing.status, now) ?? addDays(now, 7);

  await prisma.$transaction([
    prisma.application.update({
      where: { id: existing.id },
      data: {
        lastFollowedUpAt: now,
        followUpAt: nextFollowUpAt,
      },
    }),
    prisma.applicationNote.create({
      data: {
        applicationId: existing.id,
        userId,
        body: `Followed up (next check-in scheduled for ${nextFollowUpAt.toLocaleDateString()}).`,
      },
    }),
  ]);

  revalidateRadarViews(id);
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export async function snoozeFollowUp(id: string, days = 7) {
  const userId = await requireUserId();
  const normalizedDays =
    typeof days === "number" && Number.isFinite(days) ? days : 7;
  const safeDays = Math.min(Math.max(Math.round(normalizedDays), 1), 60);
  const existing = await prisma.application.findFirst({
    where: { id, userId },
    select: { id: true },
  });
  if (!existing) {
    throw new Error("Application not found.");
  }

  const nextFollowUpAt = addDays(new Date(), safeDays);
  await prisma.application.updateMany({
    where: { id: existing.id, userId },
    data: { followUpAt: nextFollowUpAt },
  });

  revalidateRadarViews(id);
}

export async function updateFollowUpDate(id: string, formData: FormData) {
  const userId = await requireUserId();
  const existing = await prisma.application.findFirst({
    where: { id, userId },
    select: { id: true },
  });
  if (!existing) {
    throw new Error("Application not found.");
  }

  const raw = formData.get("followUpAt");
  const text = typeof raw === "string" ? raw.trim() : "";
  let followUpAt: Date | null = null;
  if (text) {
    const match = ISO_DATE_RE.exec(text);
    if (!match) {
      throw new Error("Enter a valid follow-up date.");
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      throw new Error("Enter a valid follow-up date.");
    }
    followUpAt = parsed;
  }

  await prisma.application.updateMany({
    where: { id: existing.id, userId },
    data: { followUpAt },
  });

  revalidateRadarViews(id);
}
