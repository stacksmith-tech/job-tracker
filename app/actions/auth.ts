"use server";

import { Prisma } from "@prisma/client";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  type AuthFormState,
  isValidEmail,
  normalizeEmail,
  validateNewPassword,
  validateResetPasswordInput,
  validateSignInInput,
  validateSignUpInput,
} from "@/lib/auth-validation";
import { requireUserId } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import {
  isPasswordResetEmailConfigured,
  resolveAppOrigin,
  sendPasswordResetEmail,
} from "@/lib/email";
import { hashPassword, verifyPassword } from "@/lib/password";
import {
  consumePasswordResetToken,
  createPasswordResetToken,
} from "@/lib/password-reset";
import { checkRateLimit, getClientIpFromHeaders } from "@/lib/rate-limit";
import { createSession, deleteCurrentSession, getSession } from "@/lib/session";
import { clearThemeCookie, setThemeCookie } from "@/app/actions/theme";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

async function getRequestIp(): Promise<string> {
  try {
    return getClientIpFromHeaders(await headers());
  } catch {
    return "unknown";
  }
}

export async function signInAction(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const parsed = validateSignInInput(formData);
  if (!parsed.ok) {
    return parsed.state;
  }

  const { email, password, next } = parsed.data;
  const ip = await getRequestIp();
  const ipLimit = checkRateLimit(`signin:ip:${ip}`, {
    limit: 40,
    windowMs: FIFTEEN_MINUTES_MS,
  });
  const accountLimit = checkRateLimit(`signin:acct:${ip}:${email}`, {
    limit: 15,
    windowMs: FIFTEEN_MINUTES_MS,
  });
  if (!ipLimit.allowed || !accountLimit.allowed) {
    return {
      error: "Too many sign-in attempts. Please wait a few minutes and try again.",
      values: { email },
    };
  }

  let userId: string | null = null;
  try {
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, passwordHash: true, theme: true },
    });

    const valid = await verifyPassword(password, user?.passwordHash);
    if (!user || !valid) {
      return {
        error: "Invalid email or password.",
        values: { email },
      };
    }

    await deleteCurrentSession().catch(() => {});
    await createSession(user.id);
    await setThemeCookie(user.theme === "dark" ? "dark" : "light");
    userId = user.id;
  } catch (error) {
    console.error("Sign-in failed", error);
    return {
      error: "Could not sign in right now. Check that Postgres is running.",
      values: { email },
    };
  }

  if (userId) {
    revalidatePath("/", "layout");
    redirect(next);
  }

  return { error: "Could not sign in.", values: { email } };
}

export async function signUpAction(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const parsed = validateSignUpInput(formData);
  if (!parsed.ok) {
    return parsed.state;
  }

  const { name, email, password, next } = parsed.data;
  const ip = await getRequestIp();
  const ipLimit = checkRateLimit(`signup:ip:${ip}`, {
    limit: 10,
    windowMs: FIFTEEN_MINUTES_MS,
  });
  if (!ipLimit.allowed) {
    return {
      error: "Too many sign-up attempts. Please wait a few minutes and try again.",
      values: { name: name ?? "", email },
    };
  }

  try {
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      return {
        error: "Please fix the highlighted fields.",
        fieldErrors: {
          email: "An account with this email already exists.",
        },
        values: { name: name ?? "", email },
      };
    }

    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: {
        email,
        name,
        passwordHash,
      },
      select: { id: true },
    });

    await deleteCurrentSession().catch(() => {});
    await createSession(user.id);
    await setThemeCookie("light");
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        error: "Please fix the highlighted fields.",
        fieldErrors: {
          email: "An account with this email already exists.",
        },
        values: { name: name ?? "", email },
      };
    }

    console.error("Sign-up failed", error);
    return {
      error: "Could not create your account right now. Check that Postgres is running.",
      values: { name: name ?? "", email },
    };
  }

  revalidatePath("/", "layout");
  redirect(next);
}

export async function signOutAction() {
  await deleteCurrentSession();
  await clearThemeCookie();
  revalidatePath("/", "layout");
  redirect("/sign-in");
}

export async function requestPasswordResetAction(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const email = normalizeEmail(formData.get("email"));
  if (!email) {
    return {
      error: "Please fix the highlighted fields.",
      fieldErrors: { email: "Email is required." },
      values: { email },
    };
  }
  if (!isValidEmail(email)) {
    return {
      error: "Please fix the highlighted fields.",
      fieldErrors: { email: "Enter a valid email address." },
      values: { email },
    };
  }

  const ip = await getRequestIp();
  const ipLimit = checkRateLimit(`reset-req:ip:${ip}`, {
    limit: 15,
    windowMs: FIFTEEN_MINUTES_MS,
  });
  const emailLimit = checkRateLimit(`reset-req:email:${email}`, {
    limit: 5,
    windowMs: FIFTEEN_MINUTES_MS,
  });
  if (!ipLimit.allowed || !emailLimit.allowed) {
    return {
      error: "Too many password reset requests. Please wait a few minutes and try again.",
      values: { email },
    };
  }

  if (!isPasswordResetEmailConfigured()) {
    return {
      error: "Password reset email service is not configured yet.",
      values: { email },
    };
  }

  const neutralSuccess =
    "If an account with that email exists, we sent a password reset link. Check your inbox (and spam folder).";

  try {
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, name: true },
    });

    if (user) {
      const { token } = await createPasswordResetToken(user.id);
      const origin = await resolveAppOrigin();
      const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(token)}`;
      const sent = await sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        resetUrl,
      });

      if (!sent.ok) {
        console.error("[auth] Password reset delivery failed:", sent.error);
      }
    }
  } catch (error) {
    console.error("Password reset request failed", error);
    return {
      error: "Could not process your request right now. Please try again.",
      values: { email },
    };
  }

  return { success: neutralSuccess };
}

export async function resetPasswordAction(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const parsed = validateResetPasswordInput(formData);
  if (!parsed.ok) {
    return parsed.state;
  }

  const ip = await getRequestIp();
  const ipLimit = checkRateLimit(`reset-consume:ip:${ip}`, {
    limit: 10,
    windowMs: FIFTEEN_MINUTES_MS,
  });
  if (!ipLimit.allowed) {
    return {
      error: "Too many password reset attempts. Please wait a few minutes and try again.",
    };
  }

  const { token, password } = parsed.data;

  let succeeded = false;
  try {
    const result = await consumePasswordResetToken(token, password);
    if (!result.ok) {
      return { error: result.error };
    }
    succeeded = true;
  } catch (error) {
    console.error("Password reset failed", error);
    return {
      error: "Could not reset your password right now. Please try again.",
    };
  }

  if (succeeded) {
    await deleteCurrentSession();
    revalidatePath("/", "layout");
    redirect("/sign-in?reset=1");
  }

  return { error: "Could not reset your password." };
}

export async function changePasswordAction(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const userId = await requireUserId();

  const userLimit = checkRateLimit(`change-password:user:${userId}`, {
    limit: 10,
    windowMs: FIFTEEN_MINUTES_MS,
  });
  if (!userLimit.allowed) {
    return {
      error: "Too many password change attempts. Please wait a few minutes and try again.",
    };
  }

  const currentPassword =
    typeof formData.get("currentPassword") === "string"
      ? String(formData.get("currentPassword"))
      : "";
  const password =
    typeof formData.get("password") === "string"
      ? String(formData.get("password"))
      : "";
  const confirmPassword =
    typeof formData.get("confirmPassword") === "string"
      ? String(formData.get("confirmPassword"))
      : "";

  const fieldErrors: NonNullable<AuthFormState["fieldErrors"]> = {};
  if (!currentPassword) {
    fieldErrors.currentPassword = "Enter your current password.";
  }
  const passwordError = validateNewPassword(password);
  if (passwordError) {
    fieldErrors.password = passwordError;
  } else if (currentPassword && password === currentPassword) {
    fieldErrors.password = "New password must be different from your current password.";
  }
  if (!confirmPassword) {
    fieldErrors.confirmPassword = "Confirm your new password.";
  } else if (password && confirmPassword !== password) {
    fieldErrors.confirmPassword = "Passwords do not match.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      error: "Please fix the highlighted fields.",
      fieldErrors,
    };
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true },
    });

    const valid = await verifyPassword(currentPassword, user?.passwordHash);
    if (!user || !valid) {
      return {
        error: "Please fix the highlighted fields.",
        fieldErrors: { currentPassword: "Current password is incorrect." },
      };
    }

    const nextHash = await hashPassword(password);
    const activeSession = await getSession();

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: nextHash },
      }),
      prisma.session.deleteMany({
        where: activeSession
          ? { userId: user.id, id: { not: activeSession.sessionId } }
          : { userId: user.id },
      }),
    ]);

    return {
      success: "Password updated. Other active sessions have been signed out.",
    };
  } catch (error) {
    console.error("Change password failed", error);
    return {
      error: "Could not update your password right now. Please try again.",
    };
  }
}

export async function sendResetEmailForCurrentUserAction(): Promise<
  { ok: true; message: string } | { ok: false; error: string }
> {
  const userId = await requireUserId();
  const userLimit = checkRateLimit(`reset-self:user:${userId}`, {
    limit: 5,
    windowMs: FIFTEEN_MINUTES_MS,
  });
  if (!userLimit.allowed) {
    return {
      ok: false,
      error: "Too many password reset requests. Please wait a few minutes and try again.",
    };
  }
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true },
    });
    if (!user) {
      return { ok: false, error: "Account not found." };
    }

    const { token } = await createPasswordResetToken(user.id);
    const origin = await resolveAppOrigin();
    const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(token)}`;
    const sent = await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetUrl,
    });
    if (!sent.ok) {
      return { ok: false, error: sent.error };
    }
    return {
      ok: true,
      message: `Password reset link sent to ${user.email}.`,
    };
  } catch (error) {
    console.error("Failed to send reset email", error);
    return { ok: false, error: "Could not send reset email right now." };
  }
}
