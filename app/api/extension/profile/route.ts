import { NextResponse } from "next/server";
import {
  authenticateApiToken,
  extensionCorsHeaders,
} from "@/lib/api-token";
import { prisma } from "@/lib/db";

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

  const [user, profile, resume] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, name: true },
    }),
    prisma.profile.findUnique({ where: { userId } }),
    prisma.resume.findUnique({
      where: { userId },
      select: { id: true, fileName: true },
    }),
  ]);

  const fullName = profile?.fullName?.trim() || user?.name?.trim() || "";
  const { firstName, lastName } = splitName(fullName);

  return NextResponse.json(
    {
      profile: {
        fullName,
        firstName,
        lastName,
        email: profile?.email?.trim() || user?.email || "",
        phone: profile?.phone?.trim() || "",
        location: profile?.location?.trim() || "",
        linkedinUrl: profile?.linkedinUrl?.trim() || "",
        githubUrl: profile?.githubUrl?.trim() || "",
        headline: profile?.headline?.trim() || "",
        summary: profile?.summary?.trim() || "",
        skills: profile?.skills ?? [],
      },
      resume: resume ? { id: resume.id, fileName: resume.fileName } : null,
    },
    { status: 200, headers }
  );
}
