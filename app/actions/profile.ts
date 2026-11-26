"use server";

import { revalidatePath } from "next/cache";
import { requireUserId } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { postingUrl } from "@/lib/job-url";
import { getResumeForUser } from "@/lib/resumes";
import type { ParsedProfile } from "@/lib/resume-profile";
import { parseResumeText } from "@/lib/resume-profile";
import { extractResumeText, ResumeTextError } from "@/lib/resume-text";
import {
  readResumeBuffer,
  resumeKindFromMime,
} from "@/lib/resume-storage";

export type ProfileFormState = {
  error?: string;
  saved?: boolean;
};

export type ParseResumeState = {
  error?: string;
  suggestions?: ParsedProfile;
  parsedResumeLabel?: string;
};

const MAX = {
  fullName: 200,
  email: 200,
  phone: 40,
  location: 120,
  url: 300,
  headline: 200,
  summary: 2000,
  skill: 40,
  skills: 40,
};

function revalidateProfile() {
  revalidatePath("/settings/profile");
  revalidatePath("/settings/resume");
  revalidatePath("/applications/radar");
}

function optionalText(formData: FormData, key: string, max: number) {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

function parseSkillsField(formData: FormData) {
  const raw = optionalText(formData, "skills", 2000) ?? "";
  const seen = new Set<string>();
  const skills: string[] = [];
  for (const part of raw.split(/[,;]/)) {
    const token = part.trim().slice(0, MAX.skill);
    if (token.length < 2) continue;
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    skills.push(token);
    if (skills.length >= MAX.skills) break;
  }
  return skills;
}

export async function parseResume(
  prevOrResumeId?: ParseResumeState | string,
  formData?: FormData
): Promise<ParseResumeState> {
  const userId = await requireUserId();
  const rawResumeId =
    typeof prevOrResumeId === "string"
      ? prevOrResumeId
      : typeof formData?.get("resumeId") === "string"
        ? (formData.get("resumeId") as string)
        : undefined;
  const requestedResumeId = rawResumeId?.trim() || undefined;
  const resume = await getResumeForUser(userId, requestedResumeId);

  if (!resume) {
    return {
      error: requestedResumeId
        ? "Selected resume was not found."
        : "Upload a resume first.",
    };
  }

  const kind =
    resumeKindFromMime(resume.mimeType) ??
    (resume.storedName.endsWith(".docx") ? "docx" : "pdf");

  let buffer: Buffer | null;
  try {
    buffer = await readResumeBuffer(
      userId,
      resume.storedName,
      resume.blobUrl,
      resume.pathname
    );
  } catch (error) {
    console.error("[profile] resume read failed", error instanceof Error ? error.name : "error");
    return { error: "Could not open the stored resume. Try re-uploading it." };
  }

  if (!buffer) {
    return { error: "Could not open the stored resume. Try re-uploading it." };
  }

  try {
    const text = await extractResumeText(kind, buffer);
    const suggestions = parseResumeText(text);
    return {
      suggestions,
      parsedResumeLabel: resume.label || resume.fileName,
    };
  } catch (error) {
    if (error instanceof ResumeTextError) {
      return { error: error.message };
    }
    console.error("[profile] parse failed", error instanceof Error ? error.name : "error");
    return { error: "Could not parse this resume. Try a text-based PDF or .docx." };
  }
}

export async function saveProfile(
  _prev: ProfileFormState,
  formData: FormData
): Promise<ProfileFormState> {
  const userId = await requireUserId();

  const rawLinkedin = optionalText(formData, "linkedinUrl", MAX.url);
  const rawGithub = optionalText(formData, "githubUrl", MAX.url);
  const linkedinUrl = rawLinkedin ? postingUrl(rawLinkedin) : null;
  const githubUrl = rawGithub ? postingUrl(rawGithub) : null;

  if (rawLinkedin && !linkedinUrl) {
    return { error: "Enter a valid LinkedIn URL (https://…)." };
  }
  if (rawGithub && !githubUrl) {
    return { error: "Enter a valid GitHub URL (https://…)." };
  }

  const rawDigestOptIn = formData.get("weeklyDigestOptIn");
  const weeklyDigestOptIn =
    rawDigestOptIn === "true" ||
    rawDigestOptIn === "on" ||
    rawDigestOptIn === "1";

  const data: ParsedProfile & { weeklyDigestOptIn: boolean } = {
    fullName: optionalText(formData, "fullName", MAX.fullName),
    email: optionalText(formData, "email", MAX.email),
    phone: optionalText(formData, "phone", MAX.phone),
    location: optionalText(formData, "location", MAX.location),
    linkedinUrl,
    githubUrl,
    headline: optionalText(formData, "headline", MAX.headline),
    summary: optionalText(formData, "summary", MAX.summary),
    skills: parseSkillsField(formData),
    weeklyDigestOptIn,
  };

  try {
    await prisma.profile.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
  } catch {
    return { error: "Could not save the profile. Try again." };
  }

  revalidateProfile();
  return { saved: true };
}


