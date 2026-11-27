import { NextResponse } from "next/server";
import { buildInterviewIcs, safeIcsFilename } from "@/lib/calendar-ics";
import { getCurrentUserId } from "@/lib/current-user";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json(
      { error: "Unauthorized" },
      {
        status: 401,
        headers: {
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  }

  const { id } = await params;

  const application = await prisma.application.findFirst({
    where: { id, userId },
    select: {
      id: true,
      company: true,
      role: true,
      interviewAt: true,
      interviewRound: true,
      location: true,
      url: true,
      notes: true,
      timelineNotes: {
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { body: true },
      },
    },
  });

  if (!application || !application.interviewAt) {
    return NextResponse.json(
      { error: "Not found" },
      {
        status: 404,
        headers: {
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  }

  const noteParts = [
    ...application.timelineNotes.map((note) => note.body.trim()),
    application.notes?.trim() ?? "",
  ].filter(Boolean);
  const combinedNotes = noteParts.length > 0 ? noteParts.join("\n\n") : null;

  const ics = buildInterviewIcs({
    id: application.id,
    company: application.company,
    role: application.role,
    interviewAt: application.interviewAt,
    interviewRound: application.interviewRound,
    location: application.location,
    url: application.url,
    notes: combinedNotes,
  });

  const filename = safeIcsFilename(application.company, application.role);

  return new NextResponse(ics, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
