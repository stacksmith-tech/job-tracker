import { beforeEach, describe, expect, it } from "vitest";
import type { ApplicationStatus } from "@prisma/client";
import {
  archiveApplication,
  deleteApplication,
  updateApplicationStatus,
} from "@/app/actions/applications";
import { importApplications } from "@/app/actions/import-applications";
import { loadApplicationsCsv } from "@/lib/applications-csv";
import { parseCsv } from "@/lib/csv";
import { prisma } from "@/lib/db";
import { mockUserId } from "../vitest.setup";

const USER_A = "user_A";
const USER_B = "user_B";

const BOARD_MOVES: Array<[ApplicationStatus, ApplicationStatus]> = [
  ["WISHLIST", "APPLIED"],
  ["APPLIED", "INTERVIEW"],
  ["INTERVIEW", "OFFER"],
  ["INTERVIEW", "APPLIED"],
  ["OFFER", "INTERVIEW"],
  ["APPLIED", "WISHLIST"],
  ["WISHLIST", "REJECTED"],
  ["REJECTED", "APPLIED"],
  ["INTERVIEW", "REJECTED"],
  ["REJECTED", "WISHLIST"],
];

async function swallowRedirect(work: Promise<unknown>) {
  try {
    await work;
  } catch (error) {
    if (error instanceof Error && error.message === "NEXT_REDIRECT") return;
    throw error;
  }
}

function csvTable(csv: string) {
  const rows = parseCsv(csv);
  const header = rows[0] ?? [];
  return {
    header,
    rows: rows.slice(1),
    id: header.indexOf("id"),
    status: header.indexOf("status"),
    appliedAt: header.indexOf("appliedAt"),
  };
}

describe("board actions appear in CSV export", () => {
  beforeEach(() => {
    mockUserId.mockImplementation(async () => USER_A);
  });

  it.each(BOARD_MOVES)(
    "board move %s → %s writes the new status into CSV",
    async (from, to) => {
      const row = await prisma.application.create({
        data: {
          userId: USER_A,
          company: "BoardCo",
          role: "Engineer",
          status: from,
        },
      });

      await updateApplicationStatus(row.id, to);

      const table = csvTable(await loadApplicationsCsv(USER_A));
      const exported = table.rows.find((cells) => cells[table.id] === row.id);
      expect(exported).toBeTruthy();
      expect(exported?.[table.status]).toBe(to);
      if (to === "APPLIED" || to === "INTERVIEW" || to === "OFFER") {
        expect(exported?.[table.appliedAt]).not.toBe("");
      }
    }
  );

  it("CSV puts the most recently moved card first", async () => {
    const first = await prisma.application.create({
      data: {
        userId: USER_A,
        company: "First",
        role: "Engineer",
        status: "WISHLIST",
      },
    });
    const second = await prisma.application.create({
      data: {
        userId: USER_A,
        company: "Second",
        role: "Engineer",
        status: "WISHLIST",
      },
    });

    await updateApplicationStatus(first.id, "APPLIED");
    await new Promise((resolve) => setTimeout(resolve, 20));
    await updateApplicationStatus(second.id, "INTERVIEW");

    const table = csvTable(await loadApplicationsCsv(USER_A));
    expect(table.rows[0]?.[table.id]).toBe(second.id);
    expect(table.rows[0]?.[table.status]).toBe("INTERVIEW");
  });

  it("archived rows are omitted from CSV export", async () => {
    const active = await prisma.application.create({
      data: {
        userId: USER_A,
        company: "ActiveCo",
        role: "Engineer",
        status: "APPLIED",
      },
    });
    const hidden = await prisma.application.create({
      data: {
        userId: USER_A,
        company: "HiddenCo",
        role: "Engineer",
        status: "INTERVIEW",
      },
    });

    await archiveApplication(hidden.id);

    const table = csvTable(await loadApplicationsCsv(USER_A));
    const ids = table.rows.map((cells) => cells[table.id]);
    expect(ids).toContain(active.id);
    expect(ids).not.toContain(hidden.id);
  });

  it("board delete removes the row from CSV", async () => {
    const row = await prisma.application.create({
      data: {
        userId: USER_A,
        company: "GoneCo",
        role: "Engineer",
        status: "INTERVIEW",
      },
    });

    await swallowRedirect(deleteApplication(row.id));

    const table = csvTable(await loadApplicationsCsv(USER_A));
    expect(table.rows.map((cells) => cells[table.id])).not.toContain(row.id);
  });

  it("does not include another user’s rows after a board move", async () => {
    const mine = await prisma.application.create({
      data: {
        userId: USER_A,
        company: "Mine",
        role: "Engineer",
        status: "INTERVIEW",
      },
    });
    const theirs = await prisma.application.create({
      data: {
        userId: USER_B,
        company: "Theirs",
        role: "Engineer",
        status: "INTERVIEW",
      },
    });

    await updateApplicationStatus(mine.id, "APPLIED");

    const table = csvTable(await loadApplicationsCsv(USER_A));
    const ids = table.rows.map((cells) => cells[table.id]);
    expect(ids).toContain(mine.id);
    expect(ids).not.toContain(theirs.id);
    expect(table.rows.find((cells) => cells[table.id] === mine.id)?.[table.status]).toBe(
      "APPLIED"
    );
  });
});

function csvForm(text: string) {
  const form = new FormData();
  form.set("file", new File([text], "apps.csv", { type: "text/csv" }));
  return form;
}

describe("board actions round-trip through CSV upload", () => {
  beforeEach(() => {
    mockUserId.mockImplementation(async () => USER_A);
  });

  it("import of an export after Interview → Applied keeps APPLIED", async () => {
    const row = await prisma.application.create({
      data: {
        userId: USER_A,
        company: "RoundTrip",
        role: "Engineer",
        status: "INTERVIEW",
      },
    });

    await updateApplicationStatus(row.id, "APPLIED");
    const csv = await loadApplicationsCsv(USER_A);
    const result = await importApplications({}, csvForm(csv));

    expect(result.updated).toBe(1);
    expect(result.errors ?? []).toHaveLength(0);

    const updated = await prisma.application.findUnique({ where: { id: row.id } });
    expect(updated?.status).toBe("APPLIED");
    expect(updated?.appliedAt).toBeInstanceOf(Date);
  });

  it("upload with board label Applied moves INTERVIEW to APPLIED", async () => {
    const row = await prisma.application.create({
      data: {
        userId: USER_A,
        company: "LabelCo",
        role: "Engineer",
        status: "INTERVIEW",
      },
    });

    const csv = [
      "id,company,role,status",
      `${row.id},LabelCo,Engineer,Applied`,
    ].join("\n");
    const result = await importApplications({}, csvForm(csv));

    expect(result.updated).toBe(1);
    const updated = await prisma.application.findUnique({ where: { id: row.id } });
    expect(updated?.status).toBe("APPLIED");
    expect(updated?.appliedAt).toBeInstanceOf(Date);
  });

  it("upload with Reject moves a card to REJECTED", async () => {
    const row = await prisma.application.create({
      data: {
        userId: USER_A,
        company: "NoHire",
        role: "Engineer",
        status: "INTERVIEW",
      },
    });

    const csv = [
      "id,company,role,status",
      `${row.id},NoHire,Engineer,Reject`,
    ].join("\n");
    const result = await importApplications({}, csvForm(csv));

    expect(result.updated).toBe(1);
    const updated = await prisma.application.findUnique({ where: { id: row.id } });
    expect(updated?.status).toBe("REJECTED");
  });

  it("upload with empty appliedAt keeps a board-stamped date", async () => {
    const appliedAt = new Date("2026-04-01T00:00:00.000Z");
    const row = await prisma.application.create({
      data: {
        userId: USER_A,
        company: "KeepDate",
        role: "Engineer",
        status: "INTERVIEW",
        appliedAt,
      },
    });

    const csv = [
      "id,company,role,status,appliedAt",
      `${row.id},KeepDate,Engineer,APPLIED,`,
    ].join("\n");
    await importApplications({}, csvForm(csv));

    const updated = await prisma.application.findUnique({ where: { id: row.id } });
    expect(updated?.status).toBe("APPLIED");
    expect(updated?.appliedAt?.toISOString()).toBe(appliedAt.toISOString());
  });

  it("upload with explicit appliedAt preserves the CSV date and rejects unsafe URLs", async () => {
    const csv = [
      "company,role,status,url,appliedAt",
      "DateCo,Engineer,APPLIED,https://dateco.example/jobs/1,2026-03-15T00:00:00.000Z",
      "EvilCo,Engineer,WISHLIST,javascript:alert(1),",
    ].join("\n");
    const result = await importApplications({}, csvForm(csv));

    expect(result.created).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.errors).toHaveLength(1);

    const rows = await prisma.application.findMany({ where: { userId: USER_A } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.company).toBe("DateCo");
    expect(rows[0]?.appliedAt?.toISOString()).toBe("2026-03-15T00:00:00.000Z");
    expect(rows[0]?.followUpAt).toBeInstanceOf(Date);
  });

  it("exports and round-trips location, workMode, salaryRange, interviewAt, and interviewRound", async () => {
    const interviewAt = new Date("2026-06-18T17:00:00.000Z");
    const row = await prisma.application.create({
      data: {
        userId: USER_A,
        company: "CompCo",
        role: "Senior Engineer",
        status: "INTERVIEW",
        location: "San Francisco, CA",
        workMode: "HYBRID",
        salaryRange: "$180k – $210k",
        interviewAt,
        interviewRound: "System Design",
      },
    });

    const csv = await loadApplicationsCsv(USER_A);
    const parsed = parseCsv(csv);
    const header = parsed[0] ?? [];
    expect(header).toContain("location");
    expect(header).toContain("workMode");
    expect(header).toContain("salaryRange");
    expect(header).toContain("interviewAt");
    expect(header).toContain("interviewRound");

    // Re-import the exported CSV
    const result = await importApplications({}, csvForm(csv));
    expect(result.updated).toBe(1);
    expect(result.errors ?? []).toHaveLength(0);

    const updated = await prisma.application.findUnique({ where: { id: row.id } });
    expect(updated?.location).toBe("San Francisco, CA");
    expect(updated?.workMode).toBe("HYBRID");
    expect(updated?.salaryRange).toBe("$180k – $210k");
    expect(updated?.interviewAt?.toISOString()).toBe(interviewAt.toISOString());
    expect(updated?.interviewRound).toBe("System Design");
  });

  it("backwards-compatible CSV without new columns preserves existing structured fields", async () => {
    const interviewAt = new Date("2026-06-20T16:00:00.000Z");
    const row = await prisma.application.create({
      data: {
        userId: USER_A,
        company: "LegacyCo",
        role: "Staff Engineer",
        status: "INTERVIEW",
        location: "Remote (US)",
        workMode: "REMOTE",
        salaryRange: "$200k – $240k",
        interviewAt,
        interviewRound: "Final Loop",
      },
    });

    const legacyCsv = [
      "id,company,role,status",
      `${row.id},LegacyCo,Staff Engineer,OFFER`,
    ].join("\n");
    const result = await importApplications({}, csvForm(legacyCsv));
    expect(result.updated).toBe(1);
    expect(result.errors ?? []).toHaveLength(0);

    const updated = await prisma.application.findUnique({ where: { id: row.id } });
    expect(updated?.status).toBe("OFFER");
    expect(updated?.location).toBe("Remote (US)");
    expect(updated?.workMode).toBe("REMOTE");
    expect(updated?.salaryRange).toBe("$200k – $240k");
    expect(updated?.interviewAt?.toISOString()).toBe(interviewAt.toISOString());
    expect(updated?.interviewRound).toBe("Final Loop");
  });

  it("rejects invalid workMode and invalid interviewAt in CSV rows", async () => {
    const csv = [
      "company,role,status,workMode,interviewAt,location,salaryRange,interviewRound",
      "GoodCo,Engineer,INTERVIEW,on-site,2026-07-01T14:00:00.000Z,NYC,$160k,Onsite",
      "BadModeCo,Engineer,APPLIED,TELEPORT,,NYC,,",
      "BadDateCo,Engineer,INTERVIEW,REMOTE,not-a-date,,,",
    ].join("\n");
    const result = await importApplications({}, csvForm(csv));

    expect(result.created).toBe(1);
    expect(result.skipped).toBe(2);
    expect(result.errors).toHaveLength(2);

    const rows = await prisma.application.findMany({ where: { userId: USER_A } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.company).toBe("GoodCo");
    expect(rows[0]?.workMode).toBe("ONSITE");
    expect(rows[0]?.location).toBe("NYC");
    expect(rows[0]?.salaryRange).toBe("$160k");
    expect(rows[0]?.interviewRound).toBe("Onsite");
  });

  it("neutralizes CSV formula injection payloads on export while preserving plain negative numbers", async () => {
    await prisma.application.create({
      data: {
        userId: USER_A,
        company: "=HYPERLINK(\"https://evil.example\")",
        role: "+cmd|' /C calc'!A0",
        status: "WISHLIST",
        notes: "  @SUM(1,1)",
        salaryRange: "-10",
      },
    });

    const csv = await loadApplicationsCsv(USER_A);
    const parsed = parseCsv(csv);
    const header = parsed[0] ?? [];
    const row = parsed[1] ?? [];

    expect(row[header.indexOf("company")]).toBe(
      "'=HYPERLINK(\"https://evil.example\")"
    );
    expect(row[header.indexOf("role")]).toBe("'+cmd|' /C calc'!A0");
    expect(row[header.indexOf("notes")]).toBe("'  @SUM(1,1)");
    expect(row[header.indexOf("salaryRange")]).toBe("-10");
  });
});
