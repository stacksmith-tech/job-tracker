"use server";

import type { WorkMode } from "@prisma/client";
import { requireUserId } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { scoreJobAgainstProfile } from "@/lib/job-matcher";
import {
  fetchJobFromUrl,
  isSafePublicHttpUrl,
} from "@/lib/job-url-import";
import { checkRateLimit } from "@/lib/rate-limit";

const FIVE_MINUTES_MS = 5 * 60 * 1000;

export type ImportJobUrlResult =
  | {
      ok: true;
      company: string;
      role: string;
      url: string;
      location: string | null;
      workMode: WorkMode | null;
      salaryRange: string | null;
      source: string;
      matchScore: number | null;
      matchedSkills: string[];
    }
  | { ok: false; error: string };

export async function importJobFromUrl(
  rawUrl: string
): Promise<ImportJobUrlResult> {
  const userId = await requireUserId();
  const userLimit = checkRateLimit(`import-url:user:${userId}`, {
    limit: 20,
    windowMs: FIVE_MINUTES_MS,
  });
  if (!userLimit.allowed) {
    return {
      ok: false,
      error: "Too many URL import requests. Please wait a few minutes and try again.",
    };
  }

  const safe = isSafePublicHttpUrl(rawUrl);
  if (!safe) {
    return {
      ok: false,
      error: "Enter a valid public https:// job posting URL.",
    };
  }

  const imported = await fetchJobFromUrl(safe.toString());
  if (!imported) {
    return {
      ok: false,
      error:
        "Could not read job details from that URL (some sites require login or block previews). You can still fill the fields below manually.",
    };
  }

  const profile = await prisma.profile.findUnique({
    where: { userId },
    select: { headline: true, skills: true, location: true },
  });

  const hasCriteria =
    (profile?.skills?.length ?? 0) > 0 || Boolean(profile?.headline?.trim());

  let matchScore: number | null = null;
  let matchedSkills: string[] = [];

  if (hasCriteria) {
    const scored = scoreJobAgainstProfile(
      {
        externalId: imported.url,
        source:
          imported.source === "greenhouse" ||
          imported.source === "lever" ||
          imported.source === "ashby"
            ? imported.source
            : "remotive",
        company: imported.company,
        role: imported.role,
        url: imported.url,
        location: imported.location ?? "",
        remote:
          imported.workMode === "REMOTE" || /remote/i.test(imported.location ?? ""),
        salary: imported.salaryRange,
        tags: [],
        snippet: "",
        searchText: imported.descriptionText,
        publishedAt: new Date().toISOString(),
      },
      profile
    );
    matchScore = scored.matchScore;
    matchedSkills = scored.matchedSkills;
  }

  return {
    ok: true,
    company: imported.company,
    role: imported.role,
    url: imported.url,
    location: imported.location,
    workMode: imported.workMode,
    salaryRange: imported.salaryRange,
    source: imported.source,
    matchScore,
    matchedSkills,
  };
}
