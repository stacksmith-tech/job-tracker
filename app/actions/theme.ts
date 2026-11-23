"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireUserId } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import type { UserTheme } from "@/lib/session";
import { THEME_COOKIE_NAME } from "@/lib/session-token";

export async function setThemeCookie(theme: UserTheme) {
  const cookieStore = await cookies();
  cookieStore.set(THEME_COOKIE_NAME, theme, {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  });
}

export async function clearThemeCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(THEME_COOKIE_NAME);
}

export async function updateUserThemeAction(
  nextTheme: string
): Promise<UserTheme> {
  const userId = await requireUserId();
  const theme: UserTheme = nextTheme === "dark" ? "dark" : "light";

  await prisma.user.update({
    where: { id: userId },
    data: { theme },
  });

  try {
    await setThemeCookie(theme);
  } catch {
    // Ignore when invoked outside request context (e.g. unit tests)
  }

  revalidatePath("/", "layout");
  return theme;
}
