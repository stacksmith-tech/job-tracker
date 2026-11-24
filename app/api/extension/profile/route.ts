import { NextResponse } from "next/server";
import {
  authenticateApiToken,
  extensionCorsHeaders,
} from "@/lib/api-token";
import { prisma } from "@/lib/db";
import { cleanSkillLabel } from "@/lib/job-matcher";

export const dynamic = "force-dynamic";

function splitName(fullName: string | null | undefined) {
  const trimmed = fullName?.trim() ?? "";
  if (!trimmed) return { firstName: "", lastName: "" };
  const parts = trimmed.split(/\s+/);
  return {
    firstName: parts[0] ?? "",
    lastName: parts.slice(1).join(" "),
  };
}

function splitLocation(location: string | null | undefined) {
  const trimmed = location?.trim() ?? "";
  if (!trimmed) return { city: "", state: "" };
  const parts = trimmed.split(",").map((p) => p.trim()).filter(Boolean);
  return {
    city: parts[0] ?? "",
    state: parts[1] ?? "",
  };
}

export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: extensionCorsHeaders(request),
  });
}

export async function GET(request: Request) {
  const headers = extensionCorsHeaders(request);
  const userId = await authenticateApiToken(request);
  if (!userId) {
    return NextResponse.json(
      { error: "Invalid or missing API token." },
      { status: 401, headers }
    );
  }

  const [user, profile, resume, statusGroups] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, name: true },
    }),
    prisma.profile.findUnique({ where: { userId } }),
    prisma.resume.findUnique({
      where: { userId },
      select: { id: true, fileName: true, mimeType: true, sizeBytes: true },
    }),
    prisma.application.groupBy({
      by: ["status"],
      where: { userId, archivedAt: null },
      _count: { _all: true },
    }),
  ]);

  const fullName = profile?.fullName?.trim() || user?.name?.trim() || "";
  const { firstName, lastName } = splitName(fullName);
  const location = profile?.location?.trim() || "";
  const { city, state } = splitLocation(location);
  const cleanedSkills = Array.from(
    new Set((profile?.skills ?? []).map(cleanSkillLabel).filter(Boolean))
  );

  const counts = { total: 0, wishlist: 0, applied: 0, interview: 0, offer: 0 };
  for (const row of statusGroups) {
    counts.total += row._count._all;
    if (row.status === "WISHLIST") counts.wishlist = row._count._all;
    if (row.status === "APPLIED") counts.applied = row._count._all;
    if (row.status === "INTERVIEW") counts.interview = row._count._all;
    if (row.status === "OFFER") counts.offer = row._count._all;
  }

  return NextResponse.json(
    {
      profile: {
        fullName,
        firstName,
        lastName,
        email: profile?.email?.trim() || user?.email || "",
        phone: profile?.phone?.trim() || "",
        location,
        city,
        state,
        linkedinUrl: profile?.linkedinUrl?.trim() || "",
        githubUrl: profile?.githubUrl?.trim() || "",
        headline: profile?.headline?.trim() || "",
        summary: profile?.summary?.trim() || "",
        skills: cleanedSkills,
      },
      resume: resume
        ? {
            id: resume.id,
            fileName: resume.fileName,
            mimeType: resume.mimeType,
            sizeBytes: resume.sizeBytes,
          }
        : null,
      stats: counts,
    },
    { status: 200, headers }
  );
}
