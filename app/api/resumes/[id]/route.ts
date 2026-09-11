import { createReadStream } from "fs";
import { stat } from "fs/promises";
import { Readable } from "stream";
import { NextResponse } from "next/server";
import { requireUserId } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { resumeFilePath } from "@/lib/resume-storage";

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
  const userId = await requireUserId();
  const { id } = await params;

  const resume = await prisma.resume.findFirst({
    where: { id, userId },
  });

  if (!resume) {
    return new NextResponse("Not found", { status: 404 });
  }

  const filePath = resumeFilePath(resume.userId, resume.storedName);

  try {
    const info = await stat(filePath);
    const stream = Readable.toWeb(createReadStream(filePath)) as ReadableStream;
    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": resume.mimeType,
        "Content-Length": String(info.size),
        "Content-Disposition": `attachment; filename="${downloadName(resume.fileName, resume.mimeType)}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new NextResponse("File missing", { status: 404 });
  }
}
