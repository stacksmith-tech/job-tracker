import { execSync } from "child_process";
import path from "path";
import { afterEach, beforeAll, beforeEach, vi } from "vitest";

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://job:job@localhost:5432/job_tracker_test?schema=public";

process.env.DATABASE_URL = TEST_DATABASE_URL;

if (!process.env.DATABASE_URL.includes("job_tracker_test")) {
  throw new Error(
    `Refusing to run tests: DATABASE_URL must point at job_tracker_test, got ${process.env.DATABASE_URL}`
  );
}

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("NEXT_REDIRECT");
  },
}));

export const mockUserId = vi.fn(async () => "user_A");

vi.mock("@/lib/current-user", () => ({
  requireUserId: () => mockUserId(),
}));

const root = path.resolve(__dirname);

function sh(command: string) {
  execSync(command, { cwd: root, stdio: "pipe" });
}

beforeAll(async () => {
  try {
    sh(
      'docker compose exec -T db psql -U job -d postgres -c "CREATE DATABASE job_tracker_test;"'
    );
  } catch {
    try {
      sh(
        'sg docker -c "docker compose exec -T db psql -U job -d postgres -c \\"CREATE DATABASE job_tracker_test;\\""'
      );
    } catch {
      // Database already exists, or docker is invoked another way.
    }
  }

  execSync("npx prisma db push --skip-generate --accept-data-loss", {
    cwd: root,
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
  });

  const { prisma } = await import("@/lib/db");
  const rows = await prisma.$queryRaw<Array<{ current_database: string }>>`
    SELECT current_database()
  `;
  const name = rows[0]?.current_database;
  if (name !== "job_tracker_test") {
    throw new Error(
      `Refusing to wipe data: Prisma is connected to "${name}", not job_tracker_test`
    );
  }
});

async function wipeTestTables() {
  const { prisma } = await import("@/lib/db");
  await prisma.passwordResetToken.deleteMany();
  await prisma.apiToken.deleteMany();
  await prisma.watchedCompany.deleteMany();
  await prisma.session.deleteMany();
  await prisma.user.deleteMany();
  await prisma.applicationNote.deleteMany();
  await prisma.application.deleteMany();
  await prisma.profile.deleteMany();
  await prisma.resume.deleteMany();
}

beforeEach(async () => {
  await wipeTestTables();
  mockUserId.mockImplementation(async () => "user_A");
});

afterEach(async () => {
  await wipeTestTables();
});
