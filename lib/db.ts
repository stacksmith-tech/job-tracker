import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  return new PrismaClient();
}

function isCurrentClient(client: PrismaClient | undefined): client is PrismaClient {
  return Boolean(
    client &&
      "user" in client &&
      "session" in client &&
      "passwordResetToken" in client &&
      "watchedCompany" in client &&
      "apiToken" in client &&
      "resume" in client &&
      "profile" in client &&
      "applicationNote" in client &&
      client.resume
  );
}

export const prisma = isCurrentClient(globalForPrisma.prisma)
  ? globalForPrisma.prisma
  : createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export async function runDb<T>(
  fn: (db: PrismaClient) => Promise<T>
): Promise<{ ok: true; data: T } | { ok: false }> {
  try {
    return { ok: true, data: await fn(prisma) };
  } catch (error) {
    console.error("Database query failed", error);
    return { ok: false };
  }
}
