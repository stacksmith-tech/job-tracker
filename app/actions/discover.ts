"use server";

import { revalidatePath } from "next/cache";
import type { WorkMode } from "@prisma/client";
import { createApplicationRecord } from "@/lib/applications-store";
import { requireUserId } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import {
  normalizeCompanyRoleKey,
  normalizeUrlKey,
} from "@/lib/job-matcher";
import { postingUrl } from "@/lib/job-url";
import { getDefaultResume } from "@/lib/resumes";

const WORK_MODES: readonly WorkMode[] = ["REMOTE", "HYBRID", "ONSITE"];

function parseWorkMode(value: unknown): WorkMode | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase();
  return (WORK_MODES as readonly string[]).includes(normalized)
    ? (normalized as WorkMode)
    : null;
}

export type SaveDiscoveredJobInput = {
  company: string;
  role: string;
  url: string;
  status: "WISHLIST" | "APPLIED";
  note?: string;
  location?: string | null;
  workMode?: WorkMode | null;
  salaryRange?: string | null;
};

export type SaveDiscoveredJobResult =
  | { ok: true; id: string; alreadyExists: boolean }
  | { ok: false; error: string };

export async function saveDiscoveredJob(
  input: SaveDiscoveredJobInput
): Promise<SaveDiscoveredJobResult> {
  const userId = await requireUserId();

  const company =
    typeof input?.company === "string" ? input.company.trim().slice(0, 200) : "";
  const role =
    typeof input?.role === "string" ? input.role.trim().slice(0, 200) : "";
  const rawUrl =
    typeof input?.url === "string" ? input.url.trim().slice(0, 2000) : "";
  const url = rawUrl ? postingUrl(rawUrl) : null;
  const note =
    typeof input?.note === "string" && input.note.trim()
      ? input.note.trim().slice(0, 2000)
      : null;
  const location =
    typeof input?.location === "string" && input.location.trim()
      ? input.location.trim().slice(0, 120)
      : null;
  const workMode = parseWorkMode(input?.workMode);
  const salaryRange =
    typeof input?.salaryRange === "string" && input.salaryRange.trim()
      ? input.salaryRange.trim().slice(0, 80)
      : null;

  if (!company || !role) {
    return { ok: false, error: "Company and role are required." };
  }
  if (rawUrl && !url) {
    return { ok: false, error: "Job URL must be a valid http:// or https:// URL." };
  }

  const status = input.status === "APPLIED" ? "APPLIED" : "WISHLIST";
  const incomingUrlKey = normalizeUrlKey(url);
  const incomingPairKey = normalizeCompanyRoleKey(company, role);

  try {
    const existing = await prisma.application.findMany({
      where: { userId, archivedAt: null },
      select: { id: true, company: true, role: true, url: true },
    });

    const match = existing.find((row) => {
      if (incomingUrlKey && normalizeUrlKey(row.url) === incomingUrlKey) {
        return true;
      }
      return normalizeCompanyRoleKey(row.company, row.role) === incomingPairKey;
    });

    if (match) {
      return { ok: true, id: match.id, alreadyExists: true };
    }

    const defaultResume = await getDefaultResume(userId);

    const created = await createApplicationRecord(userId, {
      company,
      role,
      url,
      notes: null,
      status,
      appliedAt: status === "APPLIED" ? new Date() : null,
      resumeId: defaultResume?.id ?? null,
      location,
      workMode,
      salaryRange,
    });

    if (note) {
      await prisma.applicationNote.create({
        data: {
          applicationId: created.id,
          userId,
          body: note,
        },
      });
    }

    revalidatePath("/applications");
    revalidatePath("/applications/board");
    revalidatePath("/applications/radar");
    revalidatePath("/applications/analytics");
    revalidatePath("/applications/discover");

    return { ok: true, id: created.id, alreadyExists: false };
  } catch (error) {
    console.error("Failed to save discovered job", error);
    return { ok: false, error: "Could not save application." };
  }
}
