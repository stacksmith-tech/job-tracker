"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ApplicationStatus } from "@prisma/client";
import { requireUserId } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { isApplicationStatus } from "@/lib/application-status";
import { postingUrl } from "@/lib/job-url";
import {
  createApplicationRecord,
  deleteApplicationRecord,
  setApplicationArchivedRecord,
  updateApplicationRecord,
  updateApplicationStatusRecord,
} from "@/lib/applications-store";

export type ApplicationFieldErrors = {
  company?: string;
  role?: string;
  appliedAt?: string;
  status?: string;
};

export type ApplicationFormState = {
  error?: string;
  fieldErrors?: ApplicationFieldErrors;
};

type ApplicationFields = {
  company: string;
  role: string;
  url: string | null;
  notes: string | null;
  status: ApplicationStatus;
  appliedAt: Date | null;
};

type ParsedApplication =
  | { ok: false; error: string; fieldErrors?: ApplicationFieldErrors }
  | { ok: true; data: ApplicationFields };

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function requiredText(formData: FormData, key: string, maxLength?: number) {
  const value = formData.get(key);
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

function optionalText(formData: FormData, key: string, maxLength?: number) {
  const value = requiredText(formData, key, maxLength);
  return value.length > 0 ? value : null;
}

function optionalDate(
  formData: FormData,
  key: string
): { ok: true; date: Date | null } | { ok: false; error: string } {
  const value = optionalText(formData, key);
  if (!value) return { ok: true, date: null };

  const match = ISO_DATE_RE.exec(value);
  if (!match) {
    return { ok: false, error: "Enter a valid date." };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return { ok: false, error: "Enter a valid date." };
  }
  return { ok: true, date: parsed };
}

function parseApplicationFields(formData: FormData): ParsedApplication {
  const company = requiredText(formData, "company", 200);
  const role = requiredText(formData, "role", 200);
  const fieldErrors: ApplicationFieldErrors = {};

  if (!company) {
    fieldErrors.company = "Company is required.";
  }
  if (!role) {
    fieldErrors.role = "Role is required.";
  }

  const statusValue = requiredText(formData, "status") || "WISHLIST";
  if (!isApplicationStatus(statusValue)) {
    fieldErrors.status = "Status is invalid.";
  }

  const applied = optionalDate(formData, "appliedAt");
  if (!applied.ok) {
    fieldErrors.appliedAt = applied.error;
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      error: "Please fix the highlighted fields.",
      fieldErrors,
    };
  }

  const rawUrl = optionalText(formData, "url", 2000);
  const safeUrl = rawUrl ? postingUrl(rawUrl) : null;
  if (rawUrl && !safeUrl) {
    return {
      ok: false,
      error: "Enter a valid http:// or https:// job URL.",
    };
  }

  return {
    ok: true,
    data: {
      company,
      role,
      url: safeUrl,
      notes: optionalText(formData, "notes", 4000),
      status: statusValue as ApplicationStatus,
      appliedAt: applied.ok ? applied.date : null,
    },
  };
}

async function attachedResumeId(userId: string, formData: FormData) {
  if (formData.get("attachResume") !== "on") return null;
  const resume = await prisma.resume.findUnique({
    where: { userId },
    select: { id: true },
  });
  return resume?.id ?? null;
}

function revalidateApplication(id?: string) {
  revalidatePath("/applications");
  revalidatePath("/applications/board");
  revalidatePath("/applications/radar");
  if (id) {
    revalidatePath(`/applications/${id}`);
  }
}

export async function createApplication(
  _prev: ApplicationFormState,
  formData: FormData
): Promise<ApplicationFormState> {
  const userId = await requireUserId();
  const parsed = parseApplicationFields(formData);
  if (!parsed.ok) {
    return { error: parsed.error, fieldErrors: parsed.fieldErrors };
  }

  const resumeId = await attachedResumeId(userId, formData);

  try {
    await createApplicationRecord(userId, { ...parsed.data, resumeId });
  } catch {
    return {
      error: "Could not save the application. Check that Postgres is running.",
    };
  }

  revalidateApplication();
  redirect("/applications");
}

export async function updateApplication(
  id: string,
  _prev: ApplicationFormState,
  formData: FormData
): Promise<ApplicationFormState> {
  const userId = await requireUserId();
  const parsed = parseApplicationFields(formData);
  if (!parsed.ok) {
    return { error: parsed.error, fieldErrors: parsed.fieldErrors };
  }

  const resumeId = await attachedResumeId(userId, formData);

  try {
    const updated = await updateApplicationRecord(userId, id, {
      ...parsed.data,
      resumeId,
    });
    if (!updated) {
      return {
        error: "Could not update the application. It may have been deleted.",
      };
    }
  } catch {
    return {
      error: "Could not update the application. It may have been deleted.",
    };
  }

  revalidateApplication(id);
  redirect("/applications");
}

export async function deleteApplication(id: string) {
  const userId = await requireUserId();
  await deleteApplicationRecord(userId, id);

  revalidateApplication(id);
  redirect("/applications");
}

export async function updateApplicationStatus(
  id: string,
  status: ApplicationStatus
) {
  const userId = await requireUserId();
  if (!isApplicationStatus(status)) {
    throw new Error("Invalid status.");
  }

  const result = await updateApplicationStatusRecord(userId, id, status);

  if (result.count === 0) {
    throw new Error("Application not found.");
  }

  revalidateApplication(id);
}

export async function archiveApplication(id: string) {
  const userId = await requireUserId();
  const result = await setApplicationArchivedRecord(userId, id, true);
  if (result.count === 0) {
    throw new Error("Application not found.");
  }
  revalidateApplication(id);
}

export async function restoreApplication(id: string) {
  const userId = await requireUserId();
  const result = await setApplicationArchivedRecord(userId, id, false);
  if (result.count === 0) {
    throw new Error("Application not found.");
  }
  revalidateApplication(id);
}
