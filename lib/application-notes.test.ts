import { beforeEach, describe, expect, it } from "vitest";
import {
  addApplicationNote,
  deleteApplicationNote,
} from "@/app/actions/application-notes";
import {
  listApplicationNotes,
  migrateLegacyNotes,
} from "@/lib/application-notes";
import { prisma } from "@/lib/db";
import { mockUserId } from "../vitest.setup";

const USER_A = "user_A";
const USER_B = "user_B";

async function seedApp(userId: string, company: string, notes?: string | null) {
  return prisma.application.create({
    data: {
      userId,
      company,
      role: "Engineer",
      status: "WISHLIST",
      notes: notes ?? null,
    },
  });
}

function noteForm(body: string) {
  const form = new FormData();
  form.set("body", body);
  return form;
}

describe("application notes timeline", () => {
  beforeEach(() => {
    mockUserId.mockImplementation(async () => USER_A);
  });

  it("adds multiple notes newest-first for the owner", async () => {
    const app = await seedApp(USER_A, "NoteCo");
    await addApplicationNote(app.id, {}, noteForm("First"));
    await addApplicationNote(app.id, {}, noteForm("Second"));

    const notes = await listApplicationNotes(USER_A, app.id);
    expect(notes?.map((note) => note.body)).toEqual(["Second", "First"]);
  });

  it("copies the legacy notes blob once then clears Application.notes", async () => {
    const app = await seedApp(USER_A, "LegacyCo", "Phone screen Thursday.");
    await migrateLegacyNotes(USER_A, app.id);
    await migrateLegacyNotes(USER_A, app.id);

    const notes = await listApplicationNotes(USER_A, app.id);
    expect(notes).toHaveLength(1);
    expect(notes?.[0]?.body).toBe("Phone screen Thursday.");

    const stored = await prisma.application.findUnique({ where: { id: app.id } });
    expect(stored?.notes).toBeNull();
  });

  it("does not add a note to another user’s application", async () => {
    const theirs = await seedApp(USER_B, "SecretCo");
    const result = await addApplicationNote(
      theirs.id,
      {},
      noteForm("stolen")
    );
    expect(result.error).toMatch(/not found/i);
    expect(await prisma.applicationNote.count()).toBe(0);
  });

  it("does not list or delete another user’s notes", async () => {
    const theirs = await seedApp(USER_B, "SecretCo");
    const note = await prisma.applicationNote.create({
      data: {
        applicationId: theirs.id,
        userId: USER_B,
        body: "private",
      },
    });

    expect(await listApplicationNotes(USER_A, theirs.id)).toBeNull();
    await expect(deleteApplicationNote(theirs.id, note.id)).rejects.toThrow(
      "Note not found."
    );
    expect(
      await prisma.applicationNote.findUnique({ where: { id: note.id } })
    ).not.toBeNull();
  });

  it("rejects empty notes", async () => {
    const app = await seedApp(USER_A, "EmptyCo");
    const result = await addApplicationNote(app.id, {}, noteForm("   "));
    expect(result.error).toMatch(/write a note/i);
    expect(await prisma.applicationNote.count()).toBe(0);
  });
});
