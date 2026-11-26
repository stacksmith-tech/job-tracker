"use client";

import { useActionState, useState } from "react";
import { deleteResume, uploadResume } from "@/app/actions/resumes";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const ACCEPT =
  ".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MAX_CLIENT_BYTES = 5 * 1024 * 1024;

export function ResumeUploadForm({ hasResume }: { hasResume: boolean }) {
  const [state, action] = useActionState(uploadResume, {});
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    tooLarge: boolean;
  } | null>(null);
  const [prevState, setPrevState] = useState(state);

  if (state !== prevState) {
    setPrevState(state);
    if (!state.error) {
      setSelectedFile(null);
    }
  }

  const errorMessage = selectedFile?.tooLarge
    ? "File exceeds the 5 MB limit. Choose a smaller PDF or .docx file."
    : state.error;

  return (
    <form action={action} className="flex flex-col gap-3">
      {errorMessage ? (
        <p
          id="resume-file-error"
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {errorMessage}
        </p>
      ) : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor="file">Resume file</Label>
        <Input
          id="file"
          name="file"
          type="file"
          accept={ACCEPT}
          required
          aria-invalid={Boolean(errorMessage)}
          aria-describedby={
            errorMessage ? "resume-file-error resume-file-help" : "resume-file-help"
          }
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) {
              setSelectedFile(null);
              return;
            }
            setSelectedFile({
              name: file.name,
              tooLarge: file.size > MAX_CLIENT_BYTES,
            });
          }}
        />
        <p id="resume-file-help" className="text-xs text-muted-foreground">
          PDF or Word (.docx), 5 MB max. .doc is not supported.
        </p>
      </div>
      <div>
        <SubmitButton
          pendingLabel="Uploading…"
          disabled={!selectedFile || selectedFile.tooLarge}
        >
          {hasResume ? "Replace file" : "Upload resume"}
        </SubmitButton>
      </div>
    </form>
  );
}

export function ResumeDeleteForm() {
  return (
    <form
      action={deleteResume}
      onSubmit={(event) => {
        if (!window.confirm("Delete your uploaded resume?")) {
          event.preventDefault();
        }
      }}
    >
      <SubmitButton variant="destructive" pendingLabel="Deleting…">
        Delete
      </SubmitButton>
    </form>
  );
}
