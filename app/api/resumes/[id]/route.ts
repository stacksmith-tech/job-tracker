import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { readResumeFile, resumeDownloadHeaders } from "@/lib/resume-storage";

export const dynamic = "force-dynamic";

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

  const { contentDisposition } = resumeDownloadHeaders(
    resume.fileName,
    resume.mimeType
  );
  const headers: Record<string, string> = {
    "Content-Type": file.contentType || resume.mimeType,
    "Content-Disposition": contentDisposition,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
  if (file.size > 0) {
    headers["Content-Length"] = String(file.size);
  }

  return new NextResponse(file.stream, { status: 200, headers });
}
