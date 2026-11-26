"use server";

import { revalidatePath } from "next/cache";
import { requireUserId } from "@/lib/current-user";
import {
  createApplicationNoteRecord,
  deleteApplicationNoteRecord,
  MAX_NOTE_CHARS,
} from "@/lib/application-notes";

export type NoteFormState = {
  error?: string;
};

function revalidateNotes(applicationId: string) {
  revalidatePath(`/applications/${applicationId}`);
  revalidatePath("/applications");
  revalidatePath("/applications/board");
}

export async function addApplicationNote(
  applicationId: string,
  _prev: NoteFormState,
  formData: FormData
): Promise<NoteFormState> {
  const userId = await requireUserId();
  const raw = formData.get("body");
  const body = typeof raw === "string" ? raw.trim() : "";

  if (!body) {
    return { error: "Write a note before adding it." };
  }
  if (body.length > MAX_NOTE_CHARS) {
    return { error: `Notes can be at most ${MAX_NOTE_CHARS} characters.` };
  }

  const created = await createApplicationNoteRecord(
    userId,
    applicationId,
    body
  );
  if (!created) {
    return { error: "Application not found." };
  }

  revalidateNotes(applicationId);
  return {};
}

export async function deleteApplicationNote(
  applicationId: string,
  noteId: string
) {
  const userId = await requireUserId();
  const result = await deleteApplicationNoteRecord(
    userId,
    noteId,
    applicationId
  );
  if (result.count === 0) {
    throw new Error("Note not found.");
  }
  revalidateNotes(applicationId);
}
