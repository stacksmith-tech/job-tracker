"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  type AuthFormState,
  isValidEmail,
  normalizeEmail,
  validateResetPasswordInput,
  validateSignInInput,
  validateSignUpInput,
} from "@/lib/auth-validation";
import { prisma } from "@/lib/db";
import { resolveAppOrigin, sendPasswordResetEmail } from "@/lib/email";
import { hashPassword, verifyPassword } from "@/lib/password";
import {
  consumePasswordResetToken,
  createPasswordResetToken,
} from "@/lib/password-reset";
import { createSession, deleteCurrentSession } from "@/lib/session";

export async function signInAction(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const parsed = validateSignInInput(formData);
  if (!parsed.ok) {
    return parsed.state;
  }

  const { email, password, next } = parsed.data;

  let userId: string | null = null;
  try {
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, passwordHash: true },
    });

    const valid = await verifyPassword(password, user?.passwordHash);
    if (!user || !valid) {
      return {
        error: "Invalid email or password.",
        values: { email },
      };
    }

    await createSession(user.id);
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

    await createSession(user.id);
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
        return { error: sent.error, values: { email } };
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
