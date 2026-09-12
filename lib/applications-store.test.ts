import { beforeEach, describe, expect, it } from "vitest";
import {
  archiveApplication,
  createApplication,
  deleteApplication,
  restoreApplication,
  updateApplication,
  updateApplicationStatus,
} from "@/app/actions/applications";
import { importApplications } from "@/app/actions/import-applications";
import { listApplicationRecords } from "@/lib/applications-store";
import { prisma } from "@/lib/db";
import { mockUserId } from "../vitest.setup";

const USER_A = "user_A";
const USER_B = "user_B";

function applicationForm(fields: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    form.set(key, value);
  }
  return form;
}

async function swallowRedirect(work: Promise<unknown>) {
  try {
    await work;
  } catch (error) {
    if (error instanceof Error && error.message === "NEXT_REDIRECT") return;
    throw error;
  }
}

async function seedOwned(userId: string, company: string) {
  return prisma.application.create({
    data: {
      userId,
      company,
      role: "Engineer",
      status: "WISHLIST",
    },
  });
}

describe("per-user application isolation", () => {
  beforeEach(() => {
    mockUserId.mockImplementation(async () => USER_A);
  });

  it("create assigns userId from auth, not from client input", async () => {
    const form = applicationForm({
      company: "Acme",
      role: "Engineer",
      status: "WISHLIST",
      userId: USER_B,
    });
    await swallowRedirect(createApplication({}, form));

    const rows = await prisma.application.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.userId).toBe(USER_A);
    expect(rows[0]?.company).toBe("Acme");
  });

  it("findMany / list returns only the current user’s rows", async () => {
    await seedOwned(USER_A, "Mine");
    await seedOwned(USER_B, "Theirs");

    const mine = await listApplicationRecords(USER_A);
    expect(mine.map((row) => row.company)).toEqual(["Mine"]);
  });

  it("update with another user’s application id does not change their row", async () => {
    const theirs = await seedOwned(USER_B, "KeepMe");
    const form = applicationForm({
      company: "Hacked",
      role: "Engineer",
      status: "APPLIED",
    });

    const result = await updateApplication(theirs.id, {}, form);
    expect(result.error).toBeTruthy();

    const still = await prisma.application.findUnique({ where: { id: theirs.id } });
    expect(still?.company).toBe("KeepMe");
    expect(still?.userId).toBe(USER_B);
    expect(still?.status).toBe("WISHLIST");
  });

  it("delete with another user’s id leaves their row in place", async () => {
    const theirs = await seedOwned(USER_B, "KeepMe");
    await swallowRedirect(deleteApplication(theirs.id));

    const still = await prisma.application.findUnique({ where: { id: theirs.id } });
    expect(still).not.toBeNull();
    expect(still?.company).toBe("KeepMe");
  });

  it("archive hides from the default list and restore brings it back", async () => {
    const row = await seedOwned(USER_A, "ArchiveMe");
    await archiveApplication(row.id);

    const archived = await prisma.application.findUnique({
      where: { id: row.id },
    });
    expect(archived?.archivedAt).toBeInstanceOf(Date);
    expect(await listApplicationRecords(USER_A)).toHaveLength(0);
    expect(await listApplicationRecords(USER_A, { archived: true })).toHaveLength(
      1
    );

    await restoreApplication(row.id);
    const restored = await prisma.application.findUnique({
      where: { id: row.id },
    });
    expect(restored?.archivedAt).toBeNull();
    expect(await listApplicationRecords(USER_A)).toHaveLength(1);
  });

  it("archive/restore with another user’s id does not change their row", async () => {
    const theirs = await seedOwned(USER_B, "KeepMe");
    await expect(archiveApplication(theirs.id)).rejects.toThrow(
      "Application not found."
    );
    expect(
      (await prisma.application.findUnique({ where: { id: theirs.id } }))
        ?.archivedAt
    ).toBeNull();

    await prisma.application.update({
      where: { id: theirs.id },
      data: { archivedAt: new Date() },
    });
    await expect(restoreApplication(theirs.id)).rejects.toThrow(
      "Application not found."
    );
    expect(
      (await prisma.application.findUnique({ where: { id: theirs.id } }))
        ?.archivedAt
    ).toBeInstanceOf(Date);
  });

  it("updateStatus with another user’s id does not change their status", async () => {
    const theirs = await seedOwned(USER_B, "KeepMe");
    await expect(
      updateApplicationStatus(theirs.id, "OFFER")
    ).rejects.toThrow("Application not found.");

    const still = await prisma.application.findUnique({ where: { id: theirs.id } });
    expect(still?.status).toBe("WISHLIST");
  });

  it("board move INTERVIEW → APPLIED keeps the row and stamps appliedAt", async () => {
    const row = await prisma.application.create({
      data: {
        userId: USER_A,
        company: "MovedCo",
        role: "Engineer",
        status: "INTERVIEW",
      },
    });
    expect(row.appliedAt).toBeNull();

    await updateApplicationStatus(row.id, "APPLIED");

    const updated = await prisma.application.findUnique({ where: { id: row.id } });
    expect(updated?.status).toBe("APPLIED");
    expect(updated?.appliedAt).toBeInstanceOf(Date);

    const exported = await prisma.application.findMany({
      where: { userId: USER_A },
      select: { id: true, status: true, appliedAt: true },
    });
    expect(exported.map((item) => item.id)).toContain(row.id);
    expect(exported.find((item) => item.id === row.id)?.status).toBe("APPLIED");

    const interviewOnly = await prisma.application.findMany({
      where: { userId: USER_A, status: "INTERVIEW" },
    });
    expect(interviewOnly.map((item) => item.id)).not.toContain(row.id);
  });

  it("board move INTERVIEW → APPLIED keeps an existing appliedAt", async () => {
    const appliedAt = new Date("2026-04-01T00:00:00.000Z");
    const row = await prisma.application.create({
      data: {
        userId: USER_A,
        company: "DatedCo",
        role: "Engineer",
        status: "INTERVIEW",
        appliedAt,
      },
    });

    await updateApplicationStatus(row.id, "APPLIED");

    const updated = await prisma.application.findUnique({ where: { id: row.id } });
    expect(updated?.status).toBe("APPLIED");
    expect(updated?.appliedAt?.toISOString()).toBe(appliedAt.toISOString());
  });

  it("import without auth is rejected", async () => {
    mockUserId.mockImplementation(async () => {
      throw new Error("Unauthorized");
    });
    const form = new FormData();
    form.set(
      "file",
      new File(
        ["company,role,status\nAuthless,Eng,WISHLIST\n"],
        "apps.csv",
        { type: "text/csv" }
      )
    );

    await expect(importApplications({}, form)).rejects.toThrow("Unauthorized");
    expect(await prisma.application.count()).toBe(0);
  });

  it("import row with id belonging to user B does not modify B’s row", async () => {
    const theirs = await seedOwned(USER_B, "KeepMe");
    const csv = [
      "id,company,role,status",
      `${theirs.id},Stolen,Engineer,APPLIED`,
    ].join("\n");
    const form = new FormData();
    form.set("file", new File([csv], "apps.csv", { type: "text/csv" }));

    const result = await importApplications({}, form);
    expect(result.updated).toBe(0);
    expect(result.skipped).toBe(1);
    expect(result.errors?.[0]?.reason).toMatch(/another user/i);

    const still = await prisma.application.findUnique({ where: { id: theirs.id } });
    expect(still?.company).toBe("KeepMe");
    expect(still?.userId).toBe(USER_B);
  });

  it("import with unknown id creates a new row for the current user", async () => {
    const missingId = "clmissingid00000000000001";
    const csv = [
      "id,company,role,status",
      `${missingId},Restored,Engineer,WISHLIST`,
    ].join("\n");
    const form = new FormData();
    form.set("file", new File([csv], "apps.csv", { type: "text/csv" }));

    const result = await importApplications({}, form);
    expect(result.created).toBe(1);
    expect(result.updated).toBe(0);
    expect(result.skipped).toBe(0);
    expect(result.errors ?? []).toHaveLength(0);

    const rows = await prisma.application.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).not.toBe(missingId);
    expect(rows[0]?.userId).toBe(USER_A);
    expect(rows[0]?.company).toBe("Restored");
  });

  it("import without id creates rows for user A only", async () => {
    const form = new FormData();
    form.set(
      "file",
      new File(
        ["company,role,status\nNewCo,Engineer,WISHLIST\n"],
        "apps.csv",
        { type: "text/csv" }
      )
    );

    const result = await importApplications({}, form);
    expect(result.created).toBe(1);
    const rows = await prisma.application.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.userId).toBe(USER_A);
    expect(rows[0]?.company).toBe("NewCo");
  });
});
