"use server";

import { revalidatePath } from "next/cache";
import { requireUserId } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { getDefaultResume, MAX_RESUMES_PER_USER } from "@/lib/resumes";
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
  ok?: boolean;
  uploadedId?: string;
};

const MAX_LABEL_LENGTH = 40;
const LIMIT_ERROR = `You can store up to ${MAX_RESUMES_PER_USER} resume versions. Delete an existing version before uploading another.`;

function sanitizeLabelInput(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\x00-\x1f\x7f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_LABEL_LENGTH)
    .trim();
}

function resolveUploadLabel(rawLabel: unknown, fileName: string): string {
  const explicit = sanitizeLabelInput(rawLabel);
  if (explicit) return explicit;

  const stem = sanitizeLabelInput(fileName.replace(/\.(pdf|docx)$/i, ""));
  if (stem && stem.toLowerCase() !== "resume") {
    return stem;
  }
  return "Default";
}

function revalidateResume() {
  revalidatePath("/settings/resume");
  revalidatePath("/settings/profile");
  revalidatePath("/applications");
  revalidatePath("/applications/new");
  revalidatePath("/applications/board");
  revalidatePath("/applications/analytics");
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

  const existingCount = await prisma.resume.count({ where: { userId } });
  if (existingCount >= MAX_RESUMES_PER_USER) {
    return { error: LIMIT_ERROR };
  }

  const fileName = sanitizeResumeDisplayName(file.name || "resume");
  const buffer = Buffer.from(await file.arrayBuffer());
  const identified = identifyResume(fileName, file.type, buffer);
  if ("error" in identified) {
    return { error: identified.error };
  }

  const label = resolveUploadLabel(formData.get("label"), fileName);
  const rawMakeDefault = formData.get("makeDefault");
  const makeDefault =
    rawMakeDefault === "on" ||
    rawMakeDefault === "true" ||
    rawMakeDefault === "1";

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
    if (
      message.startsWith("Vercel Blob:") ||
      message.includes("not configured")
    ) {
      return { error: message };
    }
    return {
      error: "Could not store the resume. Try again.",
    };
  }

  let uploadedId: string;
  try {
    uploadedId = await prisma.$transaction(async (tx) => {
      const count = await tx.resume.count({ where: { userId } });
      if (count >= MAX_RESUMES_PER_USER) {
        throw new Error("RESUME_LIMIT_REACHED");
      }

      const shouldBeDefault = count === 0 || makeDefault;
      if (shouldBeDefault && count > 0) {
        await tx.resume.updateMany({
          where: { userId, isDefault: true },
          data: { isDefault: false },
        });
      }

      const created = await tx.resume.create({
        data: {
          userId,
          label,
          isDefault: shouldBeDefault,
          fileName,
          storedName: stored.storedName,
          pathname: stored.pathname,
          blobUrl: stored.blobUrl,
          mimeType: identified.mimeType,
          sizeBytes: buffer.length,
        },
        select: { id: true },
      });

      return created.id;
    });
  } catch (error) {
    await deleteResumeFile(userId, stored.storedName, stored.blobUrl).catch(
      () => {}
    );
    if (error instanceof Error && error.message === "RESUME_LIMIT_REACHED") {
      return { error: LIMIT_ERROR };
    }
    return {
      error: "Could not save the resume. Check the database and try again.",
    };
  }

  revalidateResume();
  return { ok: true, uploadedId };
}

export async function setDefaultResumeAction(
  resumeId: string
): Promise<ResumeActionState> {
  const userId = await requireUserId();
  const id = typeof resumeId === "string" ? resumeId.trim() : "";
  if (!id) {
    return { error: "Resume not found." };
  }

  const updated = await prisma.$transaction(async (tx) => {
    const target = await tx.resume.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!target) return false;

    await tx.resume.updateMany({
      where: { userId, isDefault: true },
      data: { isDefault: false },
    });
    await tx.resume.update({
      where: { id: target.id },
      data: { isDefault: true },
    });
    return true;
  });

  if (!updated) {
    return { error: "Resume not found." };
  }

  revalidateResume();
  return { ok: true };
}

export async function renameResumeAction(
  resumeId: string,
  label: string
): Promise<ResumeActionState> {
  const userId = await requireUserId();
  const id = typeof resumeId === "string" ? resumeId.trim() : "";
  if (!id) {
    return { error: "Resume not found." };
  }

  const cleaned = sanitizeLabelInput(label);
  if (!cleaned) {
    return { error: "Enter a label between 1 and 40 characters." };
  }

  const result = await prisma.resume.updateMany({
    where: { id, userId },
    data: { label: cleaned },
  });
  if (result.count === 0) {
    return { error: "Resume not found." };
  }

  revalidateResume();
  return { ok: true };
}

export async function deleteResume(
  resumeIdOrFormData?: string | FormData
): Promise<void> {
  const userId = await requireUserId();
  let targetId = "";
  if (typeof resumeIdOrFormData === "string") {
    targetId = resumeIdOrFormData.trim();
  } else if (resumeIdOrFormData instanceof FormData) {
    const raw = resumeIdOrFormData.get("resumeId");
    targetId = typeof raw === "string" ? raw.trim() : "";
  }

  const existing = targetId
    ? await prisma.resume.findFirst({ where: { id: targetId, userId } })
    : await getDefaultResume(userId);

  if (!existing) return;

  await prisma.$transaction(async (tx) => {
    const deleted = await tx.resume.deleteMany({
      where: { id: existing.id, userId },
    });
    if (deleted.count > 0 && existing.isDefault) {
      const nextDefault = await tx.resume.findFirst({
        where: { userId },
        orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
        select: { id: true },
      });
      if (nextDefault) {
        await tx.resume.update({
          where: { id: nextDefault.id },
          data: { isDefault: true },
        });
      }
    }
  });

  await deleteResumeFile(userId, existing.storedName, existing.blobUrl).catch(
    () => {}
  );
  revalidateResume();
}
