import { NextResponse } from "next/server";
import {
  authenticateApiToken,
  extensionCorsHeaders,
} from "@/lib/api-token";
import { prisma } from "@/lib/db";
import { readResumeFile } from "@/lib/resume-storage";

export const dynamic = "force-dynamic";

function safeResumeFilename(fileName: string, mimeType: string) {
  const base = fileName.replace(/[/\\"]/g, "_").trim() || "resume";
  const lower = base.toLowerCase();
  if (mimeType.includes("wordprocessingml")) {
    return lower.endsWith(".docx") ? base : `${base}.docx`;
  }
  return lower.endsWith(".pdf") ? base : `${base}.pdf`;
}

export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: extensionCorsHeaders(request),
  });
}

export async function GET(request: Request) {
  const cors = extensionCorsHeaders(request);
  const userId = await authenticateApiToken(request);
  if (!userId) {
    return NextResponse.json(
      { error: "Invalid or missing API token." },
      { status: 401, headers: cors }
    );
  }

  const resume = await prisma.resume.findUnique({
    where: { userId },
  });

  if (!resume) {
    return NextResponse.json(
      { error: "No resume uploaded yet. Upload one in Settings → Resume." },
      { status: 404, headers: cors }
    );
  }

  const file = await readResumeFile(
    resume.userId,
    resume.storedName,
    resume.blobUrl,
    resume.pathname
  );

  if (!file) {
    return NextResponse.json(
      { error: "Resume file not found on storage." },
      { status: 404, headers: cors }
    );
  }

  const fileName = safeResumeFilename(resume.fileName, resume.mimeType);
  const headers: Record<string, string> = {
    ...cors,
    "Content-Type": file.contentType || resume.mimeType,
    "Content-Disposition": `attachment; filename="${fileName}"`,
    "X-Resume-Filename": fileName,
  };
  if (file.size > 0) {
    headers["Content-Length"] = String(file.size);
  }

  return new NextResponse(file.stream, { status: 200, headers });
}
