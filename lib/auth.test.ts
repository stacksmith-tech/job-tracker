import { describe, expect, it } from "vitest";
import { changePasswordAction } from "@/app/actions/auth";
import { updateUserThemeAction } from "@/app/actions/theme";
import {
  checkPasswordRules,
  sanitizeNextPath,
  validateNewPassword,
  validateResetPasswordInput,
  validateSignInInput,
  validateSignUpInput,
} from "@/lib/auth-validation";
import { prisma } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import {
  consumePasswordResetToken,
  createPasswordResetToken,
  verifyPasswordResetToken,
} from "@/lib/password-reset";
import {
  createSessionRecord,
  deleteSessionByToken,
  hashSessionToken,
  lookupSessionByToken,
} from "@/lib/session";
import { isPlausibleSessionToken } from "@/lib/session-token";

function makeForm(fields: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    form.set(key, value);
  }
  return form;
}

describe("password hashing", () => {
  it("hashes passwords with unique salts and verifies correctly", async () => {
    const hash1 = await hashPassword("CorrectHorse1!");
    const hash2 = await hashPassword("CorrectHorse1!");

    expect(hash1).toMatch(/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
    expect(hash1).not.toBe(hash2);
    expect(await verifyPassword("CorrectHorse1!", hash1)).toBe(true);
    expect(await verifyPassword("CorrectHorse1!", hash2)).toBe(true);
    expect(await verifyPassword("WrongPassword1!", hash1)).toBe(false);
    expect(await verifyPassword("CorrectHorse1!", null)).toBe(false);
    expect(await verifyPassword("CorrectHorse1!", "bad-format")).toBe(false);
  });
});

describe("auth validation & password strength", () => {
  it("blocks open redirects and auth-page loops in next parameter", () => {
    expect(sanitizeNextPath(null)).toBe("/applications");
    expect(sanitizeNextPath("")).toBe("/applications");
    expect(sanitizeNextPath("/")).toBe("/applications");
    expect(sanitizeNextPath("/sign-in")).toBe("/applications");
    expect(sanitizeNextPath("/forgot-password")).toBe("/applications");
    expect(sanitizeNextPath("/reset-password?token=abc")).toBe("/applications");
    expect(sanitizeNextPath("/sign-up?next=/applications")).toBe("/applications");
    expect(sanitizeNextPath("//evil.example")).toBe("/applications");
    expect(sanitizeNextPath("https://evil.example/phish")).toBe("/applications");
    expect(sanitizeNextPath("/applications/board?archived=1")).toBe(
      "/applications/board?archived=1"
    );
  });

  it("enforces length, uppercase, number, and special character on new passwords", () => {
    expect(validateNewPassword("short1!A")).toBeUndefined();
    expect(validateNewPassword("Abc1!")).toMatch(/at least 8/i);
    expect(validateNewPassword("lowercase1!")).toMatch(/uppercase/i);
    expect(validateNewPassword("NoNumber!!")).toMatch(/number/i);
    expect(validateNewPassword("NoSpecial12")).toMatch(/special character/i);

    const checks = checkPasswordRules("StrongPass1!");
    expect(checks.every((c) => c.met)).toBe(true);
  });

  it("validates sign-up fields and normalizes email", () => {
    const bad = validateSignUpInput(
      makeForm({
        name: "Ada",
        email: "not-an-email",
        password: "weakpassword",
        confirmPassword: "other",
      })
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.state.fieldErrors?.email).toBeTruthy();
      expect(bad.state.fieldErrors?.password).toBeTruthy();
      expect(bad.state.fieldErrors?.confirmPassword).toBeTruthy();
    }

    const good = validateSignUpInput(
      makeForm({
        name: "  Ada Lovelace  ",
        email: "  ADA@Example.COM ",
        password: "StrongPassword123!",
        confirmPassword: "StrongPassword123!",
        next: "/settings/profile",
      })
    );
    expect(good.ok).toBe(true);
    if (good.ok) {
      expect(good.data).toEqual({
        name: "Ada Lovelace",
        email: "ada@example.com",
        password: "StrongPassword123!",
        next: "/settings/profile",
      });
    }
  });

  it("validates sign-in and reset-password fields", () => {
    const missing = validateSignInInput(makeForm({ email: "", password: "" }));
    expect(missing.ok).toBe(false);

    const valid = validateSignInInput(
      makeForm({ email: "User@Example.com", password: "secret" })
    );
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data.email).toBe("user@example.com");
    }

    const weakReset = validateResetPasswordInput(
      makeForm({
        token: "tok",
        password: "nouppercase1!",
        confirmPassword: "nouppercase1!",
      })
    );
    expect(weakReset.ok).toBe(false);

    const strongReset = validateResetPasswordInput(
      makeForm({
        token: "tok",
        password: "NewPassword1!",
        confirmPassword: "NewPassword1!",
      })
    );
    expect(strongReset.ok).toBe(true);
  });
});

describe("database session lifecycle", () => {
  it("stores only a hashed token, resolves the user, and revokes on delete", async () => {
    const user = await prisma.user.create({
      data: {
        email: "session-test@example.com",
        name: "Session Tester",
        passwordHash: await hashPassword("SuperSecret1!"),
      },
    });

    const { token, sessionId } = await createSessionRecord(user.id);
    expect(isPlausibleSessionToken(token)).toBe(true);

    const dbRow = await prisma.session.findUnique({ where: { id: sessionId } });
    expect(dbRow).not.toBeNull();
    expect(dbRow?.tokenHash).toBe(hashSessionToken(token));
    expect(dbRow?.tokenHash).not.toBe(token);

    const active = await lookupSessionByToken(token);
    expect(active?.userId).toBe(user.id);
    expect(active?.user.email).toBe("session-test@example.com");
    expect(active?.user.name).toBe("Session Tester");

    await deleteSessionByToken(token);
    expect(await lookupSessionByToken(token)).toBeNull();
  });

  it("rejects expired sessions", async () => {
    const user = await prisma.user.create({
      data: {
        email: "expired@example.com",
        passwordHash: await hashPassword("SuperSecret1!"),
      },
    });

    const { token, sessionId } = await createSessionRecord(user.id);
    await prisma.session.update({
      where: { id: sessionId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    expect(await lookupSessionByToken(token)).toBeNull();
  });
});

describe("password reset token lifecycle", () => {
  it("resets password, revokes existing sessions, and rejects token replay", async () => {
    const user = await prisma.user.create({
      data: {
        email: "reset-me@example.com",
        passwordHash: await hashPassword("OldPassword1!"),
      },
    });
    const { token: sessionToken } = await createSessionRecord(user.id);
    expect(await lookupSessionByToken(sessionToken)).not.toBeNull();

    const { token: resetToken } = await createPasswordResetToken(user.id);
    expect(await verifyPasswordResetToken(resetToken)).not.toBeNull();

    const result = await consumePasswordResetToken(resetToken, "NewStrongPass2@");
    expect(result.ok).toBe(true);

    // Password updated
    const updated = await prisma.user.findUnique({ where: { id: user.id } });
    expect(await verifyPassword("NewStrongPass2@", updated?.passwordHash)).toBe(true);
    expect(await verifyPassword("OldPassword1!", updated?.passwordHash)).toBe(false);

    // Old session revoked
    expect(await lookupSessionByToken(sessionToken)).toBeNull();

    // Replay rejected
    expect(await verifyPasswordResetToken(resetToken)).toBeNull();
    const replay = await consumePasswordResetToken(resetToken, "AnotherPass3#");
    expect(replay.ok).toBe(false);
  });

  it("changePasswordAction verifies current password and enforces strength rules", async () => {
    const user = await prisma.user.create({
      data: {
        id: "user_A",
        email: "change-pass@example.com",
        passwordHash: await hashPassword("CurrentPass1!"),
      },
    });

    const wrongCurrent = await changePasswordAction(
      {},
      makeForm({
        currentPassword: "WrongPassword1!",
        password: "NewStrongPass2@",
        confirmPassword: "NewStrongPass2@",
      })
    );
    expect(wrongCurrent.fieldErrors?.currentPassword).toMatch(/incorrect/i);

    const ok = await changePasswordAction(
      {},
      makeForm({
        currentPassword: "CurrentPass1!",
        password: "NewStrongPass2@",
        confirmPassword: "NewStrongPass2@",
      })
    );
    expect(ok.success).toMatch(/updated/i);

    const updated = await prisma.user.findUnique({ where: { id: user.id } });
    expect(await verifyPassword("NewStrongPass2@", updated?.passwordHash)).toBe(true);
  });

  it("defaults user theme to light and persists per-user theme preference", async () => {
    const userA = await prisma.user.create({
      data: {
        id: "user_A",
        email: "theme-a@example.com",
        passwordHash: await hashPassword("ThemePass1!"),
      },
    });
    const userB = await prisma.user.create({
      data: {
        id: "user_B",
        email: "theme-b@example.com",
        passwordHash: await hashPassword("ThemePass1!"),
      },
    });

    expect(userA.theme).toBe("light");
    expect(userB.theme).toBe("light");

    await updateUserThemeAction("dark");

    const refreshedA = await prisma.user.findUnique({ where: { id: "user_A" } });
    const refreshedB = await prisma.user.findUnique({ where: { id: "user_B" } });
    expect(refreshedA?.theme).toBe("dark");
    expect(refreshedB?.theme).toBe("light");
  });
});
