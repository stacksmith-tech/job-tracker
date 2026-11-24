import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";

const TOKEN_PREFIX = "jt_ext_";
const TOKEN_PATTERN = /^jt_ext_[A-Za-z0-9_-]{32,128}$/;

export function hashApiToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createApiTokenRecord(userId: string, name: string) {
  const cleanName = name.trim().slice(0, 60) || "Chrome Extension";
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
    select: { id: true, userId: true },
  });
  if (!record) {
    return null;
  }

  void prisma.apiToken
    .update({
      where: { id: record.id },
      data: { lastUsedAt: new Date() },
    })
    .catch(() => {});

  return record.userId;
}

export function extensionCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("origin") ?? "";
  const allowOrigin =
    origin.startsWith("chrome-extension://") ||
    origin.startsWith("moz-extension://") ||
    origin.startsWith("http://localhost:") ||
    origin.startsWith("http://127.0.0.1:")
      ? origin
      : "*";

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Expose-Headers": "Content-Disposition, X-Resume-Filename",
    "Cache-Control": "no-store",
  };
}
