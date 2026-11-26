import { randomUUID } from "crypto";
import { createReadStream } from "fs";
import { mkdir, stat, unlink, writeFile } from "fs/promises";
import path from "path";
import { Readable } from "stream";
import { del, get, put } from "@vercel/blob";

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

export type UploadDriver = "local" | "blob";

export type StoredResume = {
  storedName: string;
  pathname: string;
  blobUrl: string | null;
};

export type ResumeObject = {
  stream: ReadableStream;
  size: number;
  contentType: string;
};

export function resumeDir(userId: string) {
  return path.join(UPLOADS_DIR, safeUserId(userId));
}

export function newStoredName(kind: ResumeKind) {
  return `${randomUUID()}.${kind}`;
}

export function resumePathname(userId: string, storedName: string) {
  resumeFilePath(userId, storedName);
  return `resumes/${safeUserId(userId)}/${storedName}`;
}

export function uploadDriver(): UploadDriver {
  const explicit = process.env.UPLOAD_DRIVER?.trim().toLowerCase();
  const onVercel = process.env.VERCEL === "1";

  if (onVercel) return "blob";
  if (explicit === "local") return "local";
  if (explicit === "blob") return "blob";
  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) {
    return "blob";
  }
  return "local";
}

function assertBlobConfigured() {
  if (
    !process.env.BLOB_READ_WRITE_TOKEN &&
    !process.env.BLOB_STORE_ID &&
    !process.env.VERCEL_OIDC_TOKEN
  ) {
    throw new Error(
      "Resume storage is not configured. Set BLOB_READ_WRITE_TOKEN (or connect Blob + OIDC)."
    );
  }
}

function blobAccessFromUrl(url?: string | null): "private" | "public" {
  return url?.includes(".public.blob.") ? "public" : "private";
}

function isPublicStoreAccessError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /cannot use private access on a public store/i.test(message);
}

async function putResumeBlob(
  pathname: string,
  buffer: Buffer,
  mimeType: string
) {
  const options = {
    addRandomSuffix: false as const,
    contentType: mimeType,
    allowOverwrite: false as const,
  };
  try {
    return await put(pathname, buffer, { ...options, access: "private" });
  } catch (error) {
    if (!isPublicStoreAccessError(error)) throw error;
    console.warn(
      "[resume] blob store is public; uploading with public access. Download still requires auth."
    );
    return await put(pathname, buffer, { ...options, access: "public" });
  }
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
  buffer: Buffer,
  mimeType: string
): Promise<StoredResume> {
  const pathname = resumePathname(userId, storedName);
  const driver = uploadDriver();

  if (driver === "blob") {
    assertBlobConfigured();
    const blob = await putResumeBlob(pathname, buffer, mimeType);
    console.info("[resume] blob put", pathname, blobAccessFromUrl(blob.url));
    return { storedName, pathname: blob.pathname, blobUrl: blob.url };
  }

  const dir = resumeDir(userId);
  await mkdir(dir, { recursive: true });
  await writeFile(resumeFilePath(userId, storedName), buffer);
  console.info("[resume] local write", pathname);
  return { storedName, pathname, blobUrl: null };
}

export async function deleteResumeFile(
  userId: string,
  storedName: string,
  blobUrl?: string | null
) {
  const pathname = resumePathname(userId, storedName);
  if (blobUrl || uploadDriver() === "blob") {
    try {
      await del(blobUrl || pathname);
      console.info("[resume] blob del", pathname);
    } catch {
      // Already gone.
    }
    return;
  }

  try {
    await unlink(resumeFilePath(userId, storedName));
  } catch {
    // Already gone.
  }
}

export function sanitizeResumeDisplayName(fileName: string): string {
  return (
    fileName
      .replace(/[\x00-\x1f\x7f]/g, "")
      .replace(/[/\\"]/g, "_")
      .trim()
      .slice(0, 200) || "resume"
  );
}

export function resumeDownloadHeaders(fileName: string, mimeType: string) {
  const cleaned = sanitizeResumeDisplayName(fileName);
  const ext = mimeType.includes("wordprocessingml") ? ".docx" : ".pdf";
  const utf8Name = cleaned.toLowerCase().endsWith(ext)
    ? cleaned
    : `${cleaned}${ext}`;

  // HTTP header values must be ISO-8859-1 / ASCII-safe; non-ASCII filenames otherwise throw TypeError in Headers().
  const asciiBase =
    utf8Name
      .normalize("NFKD")
      .replace(/[^\x20-\x7e]/g, "_")
      .replace(/[/\\";]/g, "_")
      .replace(/\s+/g, " ")
      .trim() || `resume${ext}`;
  const asciiName = asciiBase.toLowerCase().endsWith(ext)
    ? asciiBase
    : `${asciiBase}${ext}`;

  const encodedUtf8 = encodeURIComponent(utf8Name).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );

  return {
    asciiName,
    contentDisposition: `attachment; filename="${asciiName}"; filename*=UTF-8''${encodedUtf8}`,
  };
}

export async function streamToBuffer(
  stream: ReadableStream,
  maxBytes = MAX_RESUME_BYTES + 1024
) {
  const reader = stream.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const buf = Buffer.from(value);
      total += buf.length;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error("Resume file exceeds maximum allowed size.");
      }
      chunks.push(buf);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

export async function readResumeBuffer(
  userId: string,
  storedName: string,
  blobUrl?: string | null,
  pathname?: string | null
) {
  const file = await readResumeFile(userId, storedName, blobUrl, pathname);
  if (!file) return null;
  return streamToBuffer(file.stream);
}

export async function readResumeFile(
  userId: string,
  storedName: string,
  blobUrl?: string | null,
  pathname?: string | null
): Promise<ResumeObject | null> {
  const key = pathname || resumePathname(userId, storedName);

  if (blobUrl || uploadDriver() === "blob") {
    assertBlobConfigured();
    const result = await get(blobUrl || key, {
      access: blobAccessFromUrl(blobUrl),
    });
    if (result?.statusCode !== 200 || !result.stream) {
      return null;
    }
    console.info("[resume] blob get", key);
    return {
      stream: result.stream,
      size: result.blob.size ?? 0,
      contentType: result.blob.contentType || "application/octet-stream",
    };
  }

  const filePath = resumeFilePath(userId, storedName);
  try {
    const info = await stat(filePath);
    const stream = Readable.toWeb(
      createReadStream(filePath)
    ) as ReadableStream;
    return { stream, size: info.size, contentType: "" };
  } catch {
    return null;
  }
}

export function formatBytes(sizeBytes: number) {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  const kb = sizeBytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}
