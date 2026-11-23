"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ApplicationStatus } from "@prisma/client";
import { requireUserId } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { isApplicationStatus } from "@/lib/application-status";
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
  | { ok: false; error: string; fieldErrors: ApplicationFieldErrors }
  | { ok: true; data: ApplicationFields };

function requiredText(formData: FormData, key: string) {
  const value = formData.get(key);
  if (typeof value !== "string") return "";
  return value.trim();
}

function optionalText(formData: FormData, key: string) {
  const value = requiredText(formData, key);
  return value.length > 0 ? value : null;
}

function optionalDate(
  formData: FormData,
  key: string
): { ok: true; date: Date | null } | { ok: false; error: string } {
  const value = optionalText(formData, key);
  if (!value) return { ok: true, date: null };

  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return { ok: false, error: "Enter a valid date." };
  }
  return { ok: true, date: parsed };
}

function parseApplicationFields(formData: FormData): ParsedApplication {
  const company = requiredText(formData, "company");
  const role = requiredText(formData, "role");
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

  return {
    ok: true,
    data: {
      company,
      role,
      url: optionalText(formData, "url"),
      notes: optionalText(formData, "notes"),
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
