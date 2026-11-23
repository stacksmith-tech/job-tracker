import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { readResumeFile } from "@/lib/resume-storage";

export const dynamic = "force-dynamic";

function downloadName(fileName: string, mimeType: string) {
  const base = fileName.replace(/[/\\"]/g, "_").trim() || "resume";
  const lower = base.toLowerCase();
  if (mimeType.includes("wordprocessingml")) {
    return lower.endsWith(".docx") ? base : `${base}.docx`;
  }
  return lower.endsWith(".pdf") ? base : `${base}.pdf`;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const { id } = await params;

  const resume = await prisma.resume.findFirst({
    where: { id, userId },
  });

  if (!resume) {
    return new NextResponse("Not found", { status: 404 });
  }

  const file = await readResumeFile(
    resume.userId,
    resume.storedName,
    resume.blobUrl,
    resume.pathname
  );

  if (!file) {
    return new NextResponse("File missing", { status: 404 });
  }

  const headers: Record<string, string> = {
    "Content-Type": file.contentType || resume.mimeType,
    "Content-Disposition": `attachment; filename="${downloadName(resume.fileName, resume.mimeType)}"`,
    "Cache-Control": "private, no-store",
  };
  if (file.size > 0) {
    headers["Content-Length"] = String(file.size);
  }

  return new NextResponse(file.stream, { status: 200, headers });
}
