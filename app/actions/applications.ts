"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ApplicationStatus, WorkMode } from "@prisma/client";
import { requireUserId } from "@/lib/current-user";
import { getDefaultResume, getResumeForUser } from "@/lib/resumes";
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
  workMode?: string;
  interviewAt?: string;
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
  location: string | null;
  workMode: WorkMode | null;
  salaryRange: string | null;
  interviewAt: Date | null;
  interviewRound: string | null;
};

type ParsedApplication =
  | { ok: false; error: string; fieldErrors?: ApplicationFieldErrors }
  | { ok: true; data: ApplicationFields };

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;
const WORK_MODES: readonly WorkMode[] = ["REMOTE", "HYBRID", "ONSITE"];

function isWorkMode(value: string): value is WorkMode {
  return (WORK_MODES as readonly string[]).includes(value);
}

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
  const parsed = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return { ok: false, error: "Enter a valid date." };
  }
  return { ok: true, date: parsed };
}

function optionalDateTime(
  formData: FormData,
  key: string,
  tzOffsetKey?: string
): { ok: true; date: Date | null } | { ok: false; error: string } {
  const value = optionalText(formData, key);
  if (!value) return { ok: true, date: null };

  const localMatch = LOCAL_DATETIME_RE.exec(value);
  if (localMatch) {
    const year = Number(localMatch[1]);
    const month = Number(localMatch[2]);
    const day = Number(localMatch[3]);
    const hour = Number(localMatch[4]);
    const minute = Number(localMatch[5]);
    const second = Number(localMatch[6] ?? "0");

    if (hour > 23 || minute > 59 || second > 59) {
      return { ok: false, error: "Enter a valid interview date and time." };
    }

    const calendarCheck = new Date(Date.UTC(year, month - 1, day));
    if (
      calendarCheck.getUTCFullYear() !== year ||
      calendarCheck.getUTCMonth() !== month - 1 ||
      calendarCheck.getUTCDate() !== day
    ) {
      return { ok: false, error: "Enter a valid interview date and time." };
    }

    const rawOffset = tzOffsetKey ? optionalText(formData, tzOffsetKey) : null;
    if (rawOffset && /^-?\d{1,4}$/.test(rawOffset)) {
      const offsetMinutes = Number(rawOffset);
      if (offsetMinutes >= -840 && offsetMinutes <= 840) {
        const utcMs =
          Date.UTC(year, month - 1, day, hour, minute, second) +
          offsetMinutes * 60_000;
        const parsed = new Date(utcMs);
        if (!Number.isNaN(parsed.getTime())) {
          return { ok: true, date: parsed };
        }
      }
    }

    const parsed = new Date(year, month - 1, day, hour, minute, second);
    if (Number.isNaN(parsed.getTime())) {
      return { ok: false, error: "Enter a valid interview date and time." };
    }
    return { ok: true, date: parsed };
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return { ok: false, error: "Enter a valid interview date and time." };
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

  const rawWorkMode = requiredText(formData, "workMode").toUpperCase();
  let workMode: WorkMode | null = null;
  if (rawWorkMode && rawWorkMode !== "UNSPECIFIED") {
    if (!isWorkMode(rawWorkMode)) {
      fieldErrors.workMode = "Work mode is invalid.";
    } else {
      workMode = rawWorkMode;
    }
  }

  const interview = optionalDateTime(
    formData,
    "interviewAt",
    "interviewTzOffset"
  );
  if (!interview.ok) {
    fieldErrors.interviewAt = interview.error;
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
      location: optionalText(formData, "location", 120),
      workMode,
      salaryRange: optionalText(formData, "salaryRange", 80),
      interviewAt: interview.ok ? interview.date : null,
      interviewRound: optionalText(formData, "interviewRound", 60),
    },
  };
}

async function attachedResumeId(userId: string, formData: FormData) {
  if (formData.has("resumeId")) {
    const rawId = requiredText(formData, "resumeId", 64);
    if (!rawId || rawId === "NONE") return null;
    const resume = await getResumeForUser(userId, rawId);
    return resume?.id === rawId ? resume.id : null;
  }
  if (formData.get("attachResume") !== "on") return null;
  const resume = await getDefaultResume(userId);
  return resume?.id ?? null;
}

function revalidateApplication(id?: string) {
  revalidatePath("/applications");
  revalidatePath("/applications/board");
  revalidatePath("/applications/radar");
  revalidatePath("/applications/analytics");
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
      error: "Could not save the application right now. Please try again in a moment.",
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
  const { notes: parsedNotes, ...restFields } = parsed.data;
  const notes = formData.has("notes") ? parsedNotes : undefined;

  try {
    const updated = await updateApplicationRecord(userId, id, {
      ...restFields,
      notes,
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
