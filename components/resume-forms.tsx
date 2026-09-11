"use client";

import { useActionState } from "react";
import { deleteResume, uploadResume } from "@/app/actions/resumes";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const ACCEPT =
  ".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export function ResumeUploadForm({ hasResume }: { hasResume: boolean }) {
  const [state, action] = useActionState(uploadResume, {});

  return (
    <form action={action} className="flex flex-col gap-3">
      {state.error ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {state.error}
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
        />
        <p className="text-xs text-muted-foreground">
          PDF or Word (.docx), 5 MB max. .doc is not supported.
        </p>
      </div>
      <div>
        <SubmitButton pendingLabel="Uploading…">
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
        if (!window.confirm("Delete your uploaded resume from this machine?")) {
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
