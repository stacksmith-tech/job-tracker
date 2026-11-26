import fs from "fs";
import path from "path";
import vm from "vm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  deleteResume,
  renameResumeAction,
  setDefaultResumeAction,
  uploadResume,
} from "@/app/actions/resumes";
import { prisma } from "@/lib/db";
import {
  deleteResumeFile,
  DOCX_MIME,
  formatBytes,
  identifyResume,
  PDF_MIME,
  resumeDownloadHeaders,
  resumeKindLabel,
  sanitizeResumeDisplayName,
} from "@/lib/resume-storage";
import {
  getDefaultResume,
  getResumeForUser,
  listUserResumes,
  MAX_RESUMES_PER_USER,
} from "@/lib/resumes";

const USER_A = "user_A";
const USER_B = "user_B";

function makePdfFile(name = "resume.pdf", body = "%PDF-1.4\n%test\n") {
  return new File([Buffer.from(body, "ascii")], name, { type: PDF_MIME });
}

function makeUploadForm(options: {
  file?: File;
  label?: string;
  makeDefault?: boolean;
}) {
  const form = new FormData();
  if (options.file) {
    form.set("file", options.file);
  }
  if (options.label !== undefined) {
    form.set("label", options.label);
  }
  if (options.makeDefault) {
    form.set("makeDefault", "on");
  }
  return form;
}

describe("resume storage and extension workMode pure helpers", () => {
  it("exposes MAX_RESUMES_PER_USER as 5", () => {
    expect(MAX_RESUMES_PER_USER).toBe(5);
  });

  it("identifies valid PDF and DOCX buffers and rejects legacy .doc or spoofed files", () => {
    const pdf = identifyResume(
      "Frontend.pdf",
      PDF_MIME,
      Buffer.from("%PDF-1.7\nhello", "ascii")
    );
    expect(pdf).toEqual({ kind: "pdf", mimeType: PDF_MIME });

    const docx = identifyResume(
      "Backend.docx",
      DOCX_MIME,
      Buffer.from("PK\x03\x04fakezip", "binary")
    );
    expect(docx).toEqual({ kind: "docx", mimeType: DOCX_MIME });

    const legacy = identifyResume(
      "old.doc",
      "application/msword",
      Buffer.from("doc", "ascii")
    );
    expect("error" in legacy && legacy.error).toMatch(/\.doc.*not supported/i);

    const spoofed = identifyResume(
      "fake.pdf",
      PDF_MIME,
      Buffer.from("<html>not a pdf</html>", "ascii")
    );
    expect("error" in spoofed).toBe(true);
  });

  it("sanitizes filenames and produces ASCII-safe download headers", () => {
    expect(sanitizeResumeDisplayName('  Jane/Doe"Resume\n.pdf  ')).toBe(
      "Jane_Doe_Resume.pdf"
    );
    const headers = resumeDownloadHeaders("José — Résumé.pdf", PDF_MIME);
    expect(/^[\x20-\x7e]+$/.test(headers.asciiName)).toBe(true);
    expect(headers.asciiName.endsWith(".pdf")).toBe(true);
    expect(headers.contentDisposition).toContain("filename*=UTF-8''");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(resumeKindLabel(PDF_MIME)).toBe("PDF");
    expect(resumeKindLabel(DOCX_MIME)).toBe("Word");
  });

  it("infers REMOTE, HYBRID, and ONSITE work modes in extension/shared.js", () => {
    const sharedPath = path.resolve(process.cwd(), "extension/shared.js");
    const source = fs.readFileSync(sharedPath, "utf8");
    const sandbox: Record<string, unknown> = {};
    sandbox.globalThis = sandbox;
    vm.runInNewContext(source, sandbox);

    const shared = sandbox.JobTrackerShared as {
      inferWorkMode: (
        hint: string,
        location: string,
        role: string,
        desc: string
      ) => string;
    };

    expect(shared.inferWorkMode("Hybrid", "New York, NY", "SWE", "")).toBe(
      "HYBRID"
    );
    expect(shared.inferWorkMode("", "Remote (US)", "Backend Engineer", "")).toBe(
      "REMOTE"
    );
    expect(shared.inferWorkMode("On-site", "Austin, TX", "Engineer", "")).toBe(
      "ONSITE"
    );
    expect(
      shared.inferWorkMode(
        "",
        "San Francisco, CA",
        "Staff Engineer",
        "This is a fully remote role across US time zones."
      )
    ).toBe("REMOTE");
    expect(
      shared.inferWorkMode("", "Seattle, WA", "Engineer", "Build great tools.")
    ).toBe("");
  });
});

describe("multiple resume versions (DB actions & queries)", () => {
  const createdFiles: Array<{
    userId: string;
    storedName: string;
    blobUrl: string | null;
  }> = [];

  beforeEach(async () => {
    const { mockUserId } = await import("../vitest.setup");
    mockUserId.mockImplementation(async () => USER_A);
  });

  afterEach(async () => {
    while (createdFiles.length > 0) {
      const f = createdFiles.pop();
      if (f) {
        await deleteResumeFile(f.userId, f.storedName, f.blobUrl).catch(
          () => {}
        );
      }
    }
  });

  async function trackAllFiles() {
    const rows = await prisma.resume.findMany({
      select: { userId: true, storedName: true, blobUrl: true },
    });
    for (const row of rows) {
      createdFiles.push(row);
    }
  }

  it("auto-defaults the first upload, derives filename stem, and swaps default on makeDefault", async () => {
    const first = await uploadResume(
      {},
      makeUploadForm({ file: makePdfFile("Frontend_Engineer.pdf") })
    );
    expect(first.error).toBeUndefined();
    expect(first.ok).toBe(true);

    const second = await uploadResume(
      {},
      makeUploadForm({
        file: makePdfFile("resume.pdf"),
        label: "  Backend   Systems  ",
        makeDefault: false,
      })
    );
    expect(second.error).toBeUndefined();

    const third = await uploadResume(
      {},
      makeUploadForm({
        file: makePdfFile("staff.pdf"),
        label: "Staff Fullstack",
        makeDefault: true,
      })
    );
    expect(third.error).toBeUndefined();
    await trackAllFiles();

    const list = await listUserResumes(USER_A);
    expect(list).toHaveLength(3);
    expect(list.filter((r) => r.isDefault)).toHaveLength(1);
    expect(list[0]?.label).toBe("Staff Fullstack");
    expect(list[0]?.isDefault).toBe(true);
    expect(list.map((r) => r.label)).toEqual(
      expect.arrayContaining([
        "Frontend_Engineer",
        "Backend Systems",
        "Staff Fullstack",
      ])
    );

    const def = await getDefaultResume(USER_A);
    expect(def?.id).toBe(third.uploadedId);
  });

  it("enforces the MAX_RESUMES_PER_USER limit of 5", async () => {
    for (let i = 1; i <= MAX_RESUMES_PER_USER; i += 1) {
      const res = await uploadResume(
        {},
        makeUploadForm({
          file: makePdfFile(`v${i}.pdf`),
          label: `Version ${i}`,
        })
      );
      expect(res.error).toBeUndefined();
    }
    await trackAllFiles();

    const sixth = await uploadResume(
      {},
      makeUploadForm({
        file: makePdfFile("v6.pdf"),
        label: "Version 6",
      })
    );
    expect(sixth.error).toMatch(/up to 5 resume versions/i);
    expect(await prisma.resume.count({ where: { userId: USER_A } })).toBe(5);
  });

  it("supports setDefaultResumeAction, renameResumeAction, and user isolation", async () => {
    const r1 = await uploadResume(
      {},
      makeUploadForm({ file: makePdfFile("one.pdf"), label: "General" })
    );
    const r2 = await uploadResume(
      {},
      makeUploadForm({ file: makePdfFile("two.pdf"), label: "Backend" })
    );
    await trackAllFiles();

    expect(r1.uploadedId).toBeTruthy();
    expect(r2.uploadedId).toBeTruthy();

    const switched = await setDefaultResumeAction(r2.uploadedId!);
    expect(switched.error).toBeUndefined();
    expect((await getDefaultResume(USER_A))?.id).toBe(r2.uploadedId);

    const badRename = await renameResumeAction(r1.uploadedId!, "   ");
    expect(badRename.error).toMatch(/1 and 40/i);

    const renamed = await renameResumeAction(
      r1.uploadedId!,
      "  Platform   Infra  "
    );
    expect(renamed.error).toBeUndefined();
    const fetched = await getResumeForUser(USER_A, r1.uploadedId!);
    expect(fetched?.label).toBe("Platform Infra");

    // Another user cannot view, rename, setDefault, or delete USER_A's resumes
    const { mockUserId } = await import("../vitest.setup");
    mockUserId.mockImplementation(async () => USER_B);
    expect(await getResumeForUser(USER_B, r1.uploadedId!)).toBeNull();
    expect((await setDefaultResumeAction(r1.uploadedId!)).error).toMatch(
      /not found/i
    );
    expect((await renameResumeAction(r1.uploadedId!, "Hacked")).error).toMatch(
      /not found/i
    );
    await deleteResume(r1.uploadedId!);
    expect(await prisma.resume.count({ where: { userId: USER_A } })).toBe(2);
  });

  it("promotes the next most recent resume when deleting the default, and keeps no-arg deleteResume compatible", async () => {
    const r1 = await uploadResume(
      {},
      makeUploadForm({ file: makePdfFile("first.pdf"), label: "First" })
    );
    const r2 = await uploadResume(
      {},
      makeUploadForm({ file: makePdfFile("second.pdf"), label: "Second" })
    );
    await trackAllFiles();

    // r1 is currently default; deleting without an id removes default (r1) and promotes r2
    await deleteResume();

    const remaining = await listUserResumes(USER_A);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.id).toBe(r2.uploadedId);
    expect(remaining[0]?.isDefault).toBe(true);
    expect(await getResumeForUser(USER_A, r1.uploadedId!)).toBeNull();

    // Deleting by explicit id removes the last resume cleanly
    await deleteResume(r2.uploadedId!);
    expect(await listUserResumes(USER_A)).toHaveLength(0);
  });
});
