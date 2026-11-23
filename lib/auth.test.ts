import { describe, expect, it } from "vitest";
import {
  sanitizeNextPath,
  validateSignInInput,
  validateSignUpInput,
} from "@/lib/auth-validation";
import { prisma } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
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
    const hash1 = await hashPassword("correct-horse-battery");
    const hash2 = await hashPassword("correct-horse-battery");

    expect(hash1).toMatch(/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
    expect(hash1).not.toBe(hash2);
    expect(await verifyPassword("correct-horse-battery", hash1)).toBe(true);
    expect(await verifyPassword("correct-horse-battery", hash2)).toBe(true);
    expect(await verifyPassword("wrong-password", hash1)).toBe(false);
    expect(await verifyPassword("correct-horse-battery", null)).toBe(false);
    expect(await verifyPassword("correct-horse-battery", "bad-format")).toBe(false);
  });
});

describe("auth validation", () => {
  it("blocks open redirects and auth-page loops in next parameter", () => {
    expect(sanitizeNextPath(null)).toBe("/applications");
    expect(sanitizeNextPath("")).toBe("/applications");
    expect(sanitizeNextPath("/")).toBe("/applications");
    expect(sanitizeNextPath("/sign-in")).toBe("/applications");
    expect(sanitizeNextPath("/sign-up?next=/applications")).toBe("/applications");
    expect(sanitizeNextPath("//evil.example")).toBe("/applications");
    expect(sanitizeNextPath("https://evil.example/phish")).toBe("/applications");
    expect(sanitizeNextPath("/applications/board?archived=1")).toBe(
      "/applications/board?archived=1"
    );
  });

  it("validates sign-up fields and normalizes email", () => {
    const bad = validateSignUpInput(
      makeForm({
        name: "Ada",
        email: "not-an-email",
        password: "short",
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
        password: "strongpassword123",
        confirmPassword: "strongpassword123",
        next: "/settings/profile",
      })
    );
    expect(good.ok).toBe(true);
    if (good.ok) {
      expect(good.data).toEqual({
        name: "Ada Lovelace",
        email: "ada@example.com",
        password: "strongpassword123",
        next: "/settings/profile",
      });
    }
  });

  it("validates sign-in fields", () => {
    const missing = validateSignInInput(makeForm({ email: "", password: "" }));
    expect(missing.ok).toBe(false);

    const valid = validateSignInInput(
      makeForm({ email: "User@Example.com", password: "secret" })
    );
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data.email).toBe("user@example.com");
    }
  });
});

describe("database session lifecycle", () => {
  it("stores only a hashed token, resolves the user, and revokes on delete", async () => {
    const user = await prisma.user.create({
      data: {
        email: "session-test@example.com",
        name: "Session Tester",
        passwordHash: await hashPassword("supersecret123"),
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
        passwordHash: await hashPassword("supersecret123"),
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
