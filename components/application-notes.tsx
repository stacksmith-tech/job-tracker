"use client";

import { useActionState, useState } from "react";
import {
  addApplicationNote,
  deleteApplicationNote,
} from "@/app/actions/application-notes";
import { SubmitButton } from "@/components/submit-button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_NOTE_CHARS } from "@/lib/application-notes";

export type TimelineNote = {
  id: string;
  body: string;
  createdAt: Date | string;
};

function formatNoteTime(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  return date.toLocaleString();
}

export function ApplicationNotes({
  applicationId,
  notes,
}: {
  applicationId: string;
  notes: TimelineNote[];
}) {
  const addNote = addApplicationNote.bind(null, applicationId);
  const [state, action] = useActionState(addNote, {});
  const [body, setBody] = useState("");
  const [prevTopId, setPrevTopId] = useState(notes[0]?.id ?? null);

  const currentTopId = notes[0]?.id ?? null;
  if (currentTopId !== prevTopId) {
    setPrevTopId(currentTopId);
    if (currentTopId && !state.error) {
      setBody("");
    }
  }

  const remaining = MAX_NOTE_CHARS - body.length;

  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-2">
        {state.error ? (
          <p
            id="note-body-error"
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {state.error}
          </p>
        ) : null}
        <Label htmlFor="note-body">Add a note</Label>
        <Textarea
          id="note-body"
          name="body"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="Recruiter, referral, follow-up…"
          maxLength={MAX_NOTE_CHARS}
          aria-invalid={Boolean(state.error)}
          aria-describedby={state.error ? "note-body-error" : undefined}
        />
        <div className="flex items-center justify-between gap-2">
          {remaining <= 400 ? (
            <span className="text-xs text-muted-foreground tabular-nums">
              {remaining} characters left
            </span>
          ) : (
            <span />
          )}
          <SubmitButton pendingLabel="Adding…" disabled={!body.trim()}>
            Add note
          </SubmitButton>
        </div>
      </form>

      {notes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No notes yet.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {notes.map((note) => (
            <li
              key={note.id}
              className="rounded-lg border p-3 text-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <time
                  className="text-xs text-muted-foreground"
                  suppressHydrationWarning
                  dateTime={
                    note.createdAt instanceof Date
                      ? note.createdAt.toISOString()
                      : note.createdAt
                  }
                >
                  {formatNoteTime(note.createdAt)}
                </time>
                <form
                  action={deleteApplicationNote.bind(
                    null,
                    applicationId,
                    note.id
                  )}
                  onSubmit={(event) => {
                    if (!window.confirm("Delete this note?")) {
                      event.preventDefault();
                    }
                  }}
                >
                  <SubmitButton
                    variant="ghost"
                    size="xs"
                    pendingLabel="Deleting…"
                  >
                    Delete
                  </SubmitButton>
                </form>
              </div>
              <p className="mt-2 whitespace-pre-wrap">{note.body}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
