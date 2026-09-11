import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
export const PDF_MIME = "application/pdf";
export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const UPLOADS_DIR = path.join(process.cwd(), "uploads");

export const RESUME_ERROR =
  "Only PDF or Word (.docx) files up to 5 MB.";

export type ResumeKind = "pdf" | "docx";

export function safeUserId(userId: string) {
  const safe = userId.replace(/[^a-zA-Z0-9_-]/g, "_");
  if (!safe) throw new Error("Invalid user id.");
  return safe;
}

export function resumeDir(userId: string) {
  return path.join(UPLOADS_DIR, safeUserId(userId));
}

export function newStoredName(kind: ResumeKind) {
  return `${randomUUID()}.${kind}`;
}

export function resumeFilePath(userId: string, storedName: string) {
  if (
    storedName.includes("..") ||
    storedName.includes("/") ||
    storedName.includes("\\") ||
    (!storedName.endsWith(".pdf") && !storedName.endsWith(".docx"))
  ) {
    throw new Error("Invalid stored file name.");
  }

  const dir = resumeDir(userId);
  const filePath = path.join(dir, storedName);
  const relative = path.relative(dir, filePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("Invalid stored file path.");
  }
  return filePath;
}

export function isPdfBuffer(buffer: Buffer) {
  return buffer.subarray(0, 4).toString("ascii") === "%PDF";
}

export function isZipBuffer(buffer: Buffer) {
  return buffer.subarray(0, 2).toString("ascii") === "PK";
}

export function mimeMatches(fileType: string, allowed: string[]) {
  const mime = fileType.toLowerCase().split(";")[0].trim();
  if (!mime || mime === "application/octet-stream") return true;
  return allowed.includes(mime);
}

export function identifyResume(
  fileName: string,
  fileType: string,
  buffer: Buffer
): { kind: ResumeKind; mimeType: string } | { error: string } {
  const lower = fileName.toLowerCase();
  const isDocxExt = lower.endsWith(".docx");
  const isPdfExt = lower.endsWith(".pdf");
  const isLegacyDoc = lower.endsWith(".doc") && !isDocxExt;

  if (isLegacyDoc) {
    return { error: "Word 97–2003 (.doc) is not supported. Save as .docx." };
  }

  if (isPdfExt) {
    if (!mimeMatches(fileType, [PDF_MIME])) {
      return { error: RESUME_ERROR };
    }
    if (!isPdfBuffer(buffer)) {
      return { error: RESUME_ERROR };
    }
    return { kind: "pdf", mimeType: PDF_MIME };
  }

  if (isDocxExt) {
    if (!mimeMatches(fileType, [DOCX_MIME])) {
      return { error: RESUME_ERROR };
    }
    if (!isZipBuffer(buffer)) {
      return { error: RESUME_ERROR };
    }
    return { kind: "docx", mimeType: DOCX_MIME };
  }

  return { error: RESUME_ERROR };
}

export function resumeKindFromMime(mimeType: string): ResumeKind | null {
  if (mimeType === PDF_MIME) return "pdf";
  if (mimeType === DOCX_MIME) return "docx";
  return null;
}

export function resumeKindLabel(mimeType: string) {
  return resumeKindFromMime(mimeType) === "docx" ? "Word" : "PDF";
}

export async function writeResumeFile(
  userId: string,
  storedName: string,
  buffer: Buffer
) {
  const dir = resumeDir(userId);
  await mkdir(dir, { recursive: true });
  const filePath = resumeFilePath(userId, storedName);
  await writeFile(filePath, buffer);
  return filePath;
}

export async function deleteResumeFile(userId: string, storedName: string) {
  try {
    await unlink(resumeFilePath(userId, storedName));
  } catch {
    // Already gone.
  }
}

export function formatBytes(sizeBytes: number) {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  const kb = sizeBytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}
