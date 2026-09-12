import { beforeEach, describe, expect, it } from "vitest";
import JSZip from "jszip";
import { parseResume, saveProfile } from "@/app/actions/profile";
import { prisma } from "@/lib/db";
import { DOCX_MIME, newStoredName, writeResumeFile } from "@/lib/resume-storage";
import { mockUserId } from "../vitest.setup";

const USER_A = "user_A";
const USER_B = "user_B";

async function makeDocx(paragraphs: string[]) {
  const zip = new JSZip();
  const body = paragraphs
    .map(
      (p) =>
        `<w:p><w:r><w:t xml:space="preserve">${p}</w:t></w:r></w:p>`
    )
    .join("");
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`
  );
  return Buffer.from(await zip.generateAsync({ type: "uint8array" }));
}

function profileForm(fields: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    form.set(key, value);
  }
  return form;
}

describe("profile isolation and parse", () => {
  beforeEach(() => {
    mockUserId.mockImplementation(async () => USER_A);
  });

  it("saveProfile stores a row only for the signed-in user", async () => {
    await saveProfile(
      {},
      profileForm({
        fullName: "Ada A",
        email: "ada@example.com",
        skills: "TypeScript, React",
      })
    );

    mockUserId.mockImplementation(async () => USER_B);
    await saveProfile(
      {},
      profileForm({
        fullName: "Bea B",
        email: "bea@example.com",
      })
    );

    const a = await prisma.profile.findUnique({ where: { userId: USER_A } });
    const b = await prisma.profile.findUnique({ where: { userId: USER_B } });
    expect(a?.fullName).toBe("Ada A");
    expect(a?.skills).toEqual(["TypeScript", "React"]);
    expect(b?.fullName).toBe("Bea B");
    expect(b?.email).toBe("bea@example.com");
    expect(await prisma.profile.count()).toBe(2);
  });

  it("parseResume without a resume asks the user to upload", async () => {
    const result = await parseResume({});
    expect(result.error).toMatch(/upload a resume/i);
    expect(result.suggestions).toBeUndefined();
  });

  it("parseResume reads only the current user’s resume and does not save", async () => {
    const buffer = await makeDocx([
      "Jane Marie Doe",
      "Software Engineer",
      "Seattle, WA",
      "jane.doe@example.com",
      "https://github.com/janedoe",
      "Skills",
      "TypeScript, React",
    ]);
    const stored = await writeResumeFile(
      USER_A,
      newStoredName("docx"),
      buffer,
      DOCX_MIME
    );
    await prisma.resume.create({
      data: {
        userId: USER_A,
        fileName: "jane.docx",
        storedName: stored.storedName,
        pathname: stored.pathname,
        blobUrl: stored.blobUrl,
        mimeType: DOCX_MIME,
        sizeBytes: buffer.length,
      },
    });

    mockUserId.mockImplementation(async () => USER_B);
    const asB = await parseResume({});
    expect(asB.error).toMatch(/upload a resume/i);

    mockUserId.mockImplementation(async () => USER_A);
    const asA = await parseResume({});
    expect(asA.error).toBeUndefined();
    expect(asA.suggestions?.email).toBe("jane.doe@example.com");
    expect(asA.suggestions?.fullName).toBe("Jane Marie Doe");
    expect(asA.suggestions?.skills).toEqual(
      expect.arrayContaining(["TypeScript", "React"])
    );

    expect(await prisma.profile.count()).toBe(0);
  });
});
