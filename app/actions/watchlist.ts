"use server";

import { revalidatePath } from "next/cache";
import { requireUserId } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import {
  fetchCompanyBoard,
  sanitizeBoardSlug,
  titleCaseCompany,
} from "@/lib/job-feeds";

export type WatchlistActionResult =
  | {
      ok: true;
      company: { id: string; slug: string; label: string; ats: string | null };
    }
  | { ok: false; error: string };

export async function addWatchedCompany(
  rawSlug: string,
  options?: { skipProbe?: boolean; ats?: string | null }
): Promise<WatchlistActionResult> {
  const userId = await requireUserId();
  const slug = sanitizeBoardSlug(rawSlug);
  if (!slug) {
    return {
      ok: false,
      error: "Enter a company slug like stripe, figma, discord, or linear.",
    };
  }

  let detectedAts: string | null = options?.ats ?? null;
  if (!options?.skipProbe) {
    const probed = await fetchCompanyBoard(slug);
    if (probed.jobs.length === 0) {
      return {
        ok: false,
        error:
          probed.warnings[0] ??
          `No public Greenhouse, Lever, or Ashby board found for "${slug}".`,
      };
    }
    detectedAts = probed.sourcesLoaded[0] ?? null;
  }

  const label = titleCaseCompany(slug);
  const saved = await prisma.watchedCompany.upsert({
    where: { userId_slug: { userId, slug } },
    create: { userId, slug, label, ats: detectedAts },
    update: { label, ats: detectedAts ?? undefined },
    select: { id: true, slug: true, label: true, ats: true },
  });

  revalidatePath("/applications/discover");
  return { ok: true, company: saved };
}

export async function removeWatchedCompany(id: string) {
  const userId = await requireUserId();
  await prisma.watchedCompany.deleteMany({
    where: { id, userId },
  });
  revalidatePath("/applications/discover");
}
