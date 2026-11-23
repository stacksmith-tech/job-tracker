import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/password";

export const PASSWORD_RESET_TTL_MS = 1000 * 60 * 60; // 1 hour

const RESET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

export function hashResetToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createPasswordResetToken(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashResetToken(token);
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

  await prisma.$transaction([
    prisma.passwordResetToken.deleteMany({
      where: { userId, usedAt: null },
    }),
    prisma.passwordResetToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
    }),
  ]);

  return { token, expiresAt };
}

export async function verifyPasswordResetToken(
  token: string | undefined | null
): Promise<{ id: string; userId: string } | null> {
  if (!token || !RESET_TOKEN_PATTERN.test(token)) {
    return null;
  }

  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashResetToken(token) },
    select: {
      id: true,
      userId: true,
      expiresAt: true,
      usedAt: true,
    },
  });

  if (!record || record.usedAt || record.expiresAt <= new Date()) {
    return null;
  }

  return { id: record.id, userId: record.userId };
}

export async function consumePasswordResetToken(
  token: string,
  newPassword: string
): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  const verified = await verifyPasswordResetToken(token);
  if (!verified) {
    return {
      ok: false,
      error: "This password reset link is invalid or has expired. Request a new one.",
    };
  }

  const passwordHash = await hashPassword(newPassword);
  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const claimed = await tx.passwordResetToken.updateMany({
      where: {
        id: verified.id,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: { usedAt: now },
    });

    if (claimed.count === 0) {
      return false;
    }

    await tx.user.update({
      where: { id: verified.userId },
      data: { passwordHash },
    });

    // Revoke all existing sessions so stolen cookies cannot survive a reset.
    await tx.session.deleteMany({
      where: { userId: verified.userId },
    });

    return true;
  });

  if (!updated) {
    return {
      ok: false,
      error: "This password reset link has already been used or expired.",
    };
  }

  return { ok: true, userId: verified.userId };
}
