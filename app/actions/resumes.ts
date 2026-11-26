"use server";

import { revalidatePath } from "next/cache";
import { requireUserId } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { getDefaultResume } from "@/lib/resumes";
import {
  deleteResumeFile,
  identifyResume,
  MAX_RESUME_BYTES,
  newStoredName,
  RESUME_ERROR,
  sanitizeResumeDisplayName,
  writeResumeFile,
} from "@/lib/resume-storage";

export type ResumeActionState = {
  error?: string;
};

function revalidateResume() {
  revalidatePath("/settings/resume");
  revalidatePath("/settings/profile");
  revalidatePath("/applications");
  revalidatePath("/applications/new");
  revalidatePath("/applications/board");
}

export async function uploadResume(
  _prev: ResumeActionState,
  formData: FormData
): Promise<ResumeActionState> {
  const userId = await requireUserId();
  const file = formData.get("file");

  if (!(file instanceof File) || file.size === 0) {
    return { error: "Choose a PDF or Word (.docx) file to upload." };
  }

  if (file.size > MAX_RESUME_BYTES) {
    return { error: RESUME_ERROR };
  }

  const fileName = sanitizeResumeDisplayName(file.name || "resume");
  const buffer = Buffer.from(await file.arrayBuffer());
  const identified = identifyResume(fileName, file.type, buffer);
  if ("error" in identified) {
    return { error: identified.error };
  }

  const storedName = newStoredName(identified.kind);
  let stored;
  try {
    stored = await writeResumeFile(
      userId,
      storedName,
      buffer,
      identified.mimeType
    );
  } catch (error) {
    console.error("[resume] write failed", error);
    const message = error instanceof Error ? error.message : "";
    if (message.startsWith("Vercel Blob:") || message.includes("not configured")) {
      return { error: message };
    }
    return {
      error: "Could not store the resume. Try again.",
    };
  }

  const previous = await getDefaultResume(userId);

  try {
    if (previous) {
      await prisma.resume.update({
        where: { id: previous.id },
        data: {
          fileName,
          storedName: stored.storedName,
          pathname: stored.pathname,
          blobUrl: stored.blobUrl,
          mimeType: identified.mimeType,
          sizeBytes: buffer.length,
        },
      });
    } else {
      await prisma.resume.create({
        data: {
          userId,
          isDefault: true,
          fileName,
          storedName: stored.storedName,
          pathname: stored.pathname,
          blobUrl: stored.blobUrl,
          mimeType: identified.mimeType,
          sizeBytes: buffer.length,
        },
      });
    }
  } catch {
    await deleteResumeFile(userId, stored.storedName, stored.blobUrl).catch(() => {});
    return {
      error: "Could not save the resume. Check the database and try again.",
    };
  }

  if (previous && previous.storedName !== stored.storedName) {
    await deleteResumeFile(userId, previous.storedName, previous.blobUrl).catch(
      () => {}
    );
  }

  revalidateResume();
  return {};
}

export async function deleteResume() {
  const userId = await requireUserId();
  const existing = await getDefaultResume(userId);

  if (!existing) return;

  await prisma.resume.delete({ where: { id: existing.id } });
  await deleteResumeFile(userId, existing.storedName, existing.blobUrl);
  revalidateResume();
}
