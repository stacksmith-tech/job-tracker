import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";

const TOKEN_PREFIX = "jt_ext_";
const TOKEN_PATTERN = /^jt_ext_[A-Za-z0-9_-]{32,128}$/;
const LAST_USED_THROTTLE_MS = 5 * 60 * 1000;
const EXTENSION_ORIGIN_PATTERN = /^(chrome-extension|moz-extension):\/\/[a-z0-9-]+$/i;

export function hashApiToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createApiTokenRecord(userId: string, name: string) {
  const cleanName =
    (typeof name === "string" ? name : "").trim().slice(0, 60) || "Chrome Extension";
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  const tokenHash = hashApiToken(token);
  const prefix = token.slice(0, 14);

  const created = await prisma.apiToken.create({
    data: {
      userId,
      name: cleanName,
      tokenHash,
      prefix,
    },
    select: {
      id: true,
      name: true,
      prefix: true,
      createdAt: true,
    },
  });

  return { ...created, token };
}

export async function authenticateApiToken(
  request: Request
): Promise<string | null> {
  const header = request.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  const rawToken = match?.[1]?.trim();
  if (!rawToken || !TOKEN_PATTERN.test(rawToken)) {
    return null;
  }

  const record = await prisma.apiToken.findUnique({
    where: { tokenHash: hashApiToken(rawToken) },
    select: { id: true, userId: true, lastUsedAt: true },
  });
  if (!record) {
    return null;
  }

  const now = new Date();
  if (
    !record.lastUsedAt ||
    now.getTime() - record.lastUsedAt.getTime() >= LAST_USED_THROTTLE_MS
  ) {
    void prisma.apiToken
      .update({
        where: { id: record.id },
        data: { lastUsedAt: now },
      })
      .catch(() => {});
  }

  return record.userId;
}

export function isAllowedExtensionOrigin(
  origin: string | null | undefined,
  requestUrl?: string
): boolean {
  if (!origin) return false;
  const trimmed = origin.trim();
  if (!trimmed || trimmed.length > 256 || /[\r\n]/.test(trimmed)) {
    return false;
  }

  if (EXTENSION_ORIGIN_PATTERN.test(trimmed)) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.origin === trimmed &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return true;
    }

    if (requestUrl) {
      const reqOrigin = new URL(requestUrl).origin;
      if (parsed.origin === reqOrigin) {
        return true;
      }
    }
  } catch {
    return false;
  }

  return false;
}

export function extensionCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("origin")?.trim() ?? "";
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Expose-Headers": "Content-Disposition, X-Resume-Filename",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    Vary: "Origin",
  };

  if (isAllowedExtensionOrigin(origin, request.url)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }

  return headers;
}
