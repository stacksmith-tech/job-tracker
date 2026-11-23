import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import {
  isPlausibleSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
} from "@/lib/session-token";

export type UserTheme = "light" | "dark";

export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
  theme: UserTheme;
};

export type ActiveSession = {
  sessionId: string;
  userId: string;
  user: SessionUser;
  expiresAt: Date;
};

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSessionRecord(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  const session = await prisma.session.create({
    data: {
      tokenHash,
      userId,
      expiresAt,
    },
    select: {
      id: true,
      expiresAt: true,
    },
  });

  return { token, sessionId: session.id, expiresAt: session.expiresAt };
}

export async function createSession(userId: string) {
  const { token, expiresAt } = await createSessionRecord(userId);
  const cookieStore = await cookies();

  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    expires: expiresAt,
    path: "/",
  });
}

export async function lookupSessionByToken(
  token: string | undefined | null
): Promise<ActiveSession | null> {
  if (!isPlausibleSessionToken(token)) {
    return null;
  }

  const tokenHash = hashSessionToken(token);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          theme: true,
        },
      },
    },
  });

  if (!session) {
    return null;
  }

  if (session.expiresAt <= new Date()) {
    void prisma.session
      .deleteMany({ where: { id: session.id } })
      .catch(() => {});
    return null;
  }

  return {
    sessionId: session.id,
    userId: session.userId,
    user: {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
      theme: session.user.theme === "dark" ? "dark" : "light",
    },
    expiresAt: session.expiresAt,
  };
}

export const getSession = cache(async (): Promise<ActiveSession | null> => {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) {
      return null;
    }

    return await lookupSessionByToken(token);
  } catch (error) {
    console.error("Failed to verify session", error);
    return null;
  }
});

export async function deleteSessionByToken(token: string | undefined | null) {
  if (!isPlausibleSessionToken(token)) {
    return;
  }

  await prisma.session.deleteMany({
    where: { tokenHash: hashSessionToken(token) },
  });
}

export async function deleteCurrentSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (token) {
    try {
      await deleteSessionByToken(token);
    } catch (error) {
      console.error("Failed to delete session record", error);
    }
  }

  cookieStore.delete(SESSION_COOKIE_NAME);
}
