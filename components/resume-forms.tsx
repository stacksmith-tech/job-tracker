"use client";

import { useActionState, useState, useTransition } from "react";
import {
  deleteResume,
  renameResumeAction,
  setDefaultResumeAction,
  uploadResume,
} from "@/app/actions/resumes";
import { SubmitButton } from "@/components/submit-button";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const ACCEPT =
  ".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MAX_CLIENT_BYTES = 5 * 1024 * 1024;
const MAX_LABEL_LENGTH = 40;

export type ResumeVersionItemData = {
  id: string;
  label: string;
  isDefault: boolean;
  fileName: string;
  kindLabel: string;
  formattedSize: string;
  uploadedDateLabel: string;
};

export function ResumeUploadForm({
  currentCount,
  maxCount,
}: {
  currentCount: number;
  maxCount: number;
}) {
  const [state, action] = useActionState(uploadResume, {});
  const [label, setLabel] = useState("");
  const [makeDefault, setMakeDefault] = useState(currentCount === 0);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    tooLarge: boolean;
  } | null>(null);
  const [prevState, setPrevState] = useState(state);

  if (state !== prevState) {
    setPrevState(state);
    if (state.ok && !state.error) {
      setSelectedFile(null);
      setLabel("");
      setMakeDefault(false);
      setFileInputKey((prev) => prev + 1);
    }
  }

  const remaining = Math.max(0, maxCount - currentCount);
  const isAtLimit = remaining === 0;
  const isFirstResume = currentCount === 0;

  const errorMessage = selectedFile?.tooLarge
    ? "File exceeds the 5 MB limit. Choose a smaller PDF or .docx file."
    : state.error;

  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {currentCount} / {maxCount} versions used
        </span>
        <span>
          {isAtLimit
            ? "Limit reached — delete a version to upload another."
            : `${remaining} ${remaining === 1 ? "slot" : "slots"} remaining`}
        </span>
      </div>

      {errorMessage ? (
        <p
          id="resume-file-error"
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {errorMessage}
        </p>
      ) : null}

      {state.ok && !errorMessage ? (
        <p
          role="status"
          aria-live="polite"
          className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
        >
          Resume version uploaded.
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        <Label htmlFor="resume-label">Version label (optional)</Label>
        <Input
          id="resume-label"
          name="label"
          type="text"
          maxLength={MAX_LABEL_LENGTH}
          placeholder="e.g. Frontend, Backend, General"
          value={label}
          disabled={isAtLimit}
          onChange={(event) => setLabel(event.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          1–{MAX_LABEL_LENGTH} characters. Leave blank to use the file name or{" "}
          &ldquo;Default&rdquo;.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="resume-file">Resume file</Label>
        <Input
          key={fileInputKey}
          id="resume-file"
          name="file"
          type="file"
          accept={ACCEPT}
          required
          disabled={isAtLimit}
          aria-invalid={Boolean(errorMessage)}
          aria-describedby={
            errorMessage
              ? "resume-file-error resume-file-help"
              : "resume-file-help"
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

      <label className="flex items-center gap-2 text-sm">
        <input
          id="resume-make-default"
          name="makeDefault"
          type="checkbox"
          className="size-4 rounded border-input accent-primary"
          checked={isFirstResume ? true : makeDefault}
          disabled={isAtLimit || isFirstResume}
          onChange={(event) => setMakeDefault(event.target.checked)}
        />
        <span>
          {isFirstResume
            ? "Set as default resume (automatic for your first upload)"
            : "Set as default resume"}
        </span>
      </label>

      <div>
        <SubmitButton
          pendingLabel="Uploading…"
          disabled={isAtLimit || !selectedFile || selectedFile.tooLarge}
        >
          Upload resume version
        </SubmitButton>
      </div>
    </form>
  );
}

export function ResumeVersionRow({
  resume,
  hasOtherResumes,
}: {
  resume: ResumeVersionItemData;
  hasOtherResumes: boolean;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftLabel, setDraftLabel] = useState(resume.label);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSetDefault() {
    setActionError(null);
    startTransition(async () => {
      const result = await setDefaultResumeAction(resume.id);
      if (result.error) {
        setActionError(result.error);
      }
    });
  }

  function handleRenameSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = draftLabel.trim();
    if (!trimmed) {
      setActionError("Enter a label between 1 and 40 characters.");
      return;
    }
    setActionError(null);
    startTransition(async () => {
      const result = await renameResumeAction(resume.id, trimmed);
      if (result.error) {
        setActionError(result.error);
      } else {
        setIsEditing(false);
      }
    });
  }

  return (
    <div className="rounded-lg border p-4 text-sm">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            {isEditing ? (
              <form
                onSubmit={handleRenameSubmit}
                className="flex flex-wrap items-center gap-2"
              >
                <Input
                  type="text"
                  aria-label="Resume version label"
                  maxLength={MAX_LABEL_LENGTH}
                  value={draftLabel}
                  disabled={isPending}
                  onChange={(event) => setDraftLabel(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setDraftLabel(resume.label);
                      setActionError(null);
                      setIsEditing(false);
                    }
                  }}
                  className="h-8 max-w-xs"
                  autoFocus
                />
                <Button type="submit" size="sm" disabled={isPending}>
                  {isPending ? "Saving…" : "Save"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={isPending}
                  onClick={() => {
                    setDraftLabel(resume.label);
                    setActionError(null);
                    setIsEditing(false);
                  }}
                >
                  Cancel
                </Button>
              </form>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-medium text-foreground">{resume.label}</p>
                {resume.isDefault ? <Badge>Default</Badge> : null}
                <Badge variant="outline">{resume.kindLabel}</Badge>
              </div>
            )}

            <p className="truncate text-muted-foreground" title={resume.fileName}>
              {resume.fileName}
            </p>
            <p className="text-xs text-muted-foreground">
              {resume.formattedSize} · uploaded {resume.uploadedDateLabel}
            </p>
          </div>
        </div>

        {actionError ? (
          <p
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive"
          >
            {actionError}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/resumes/${resume.id}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Download
          </a>

          {!resume.isDefault ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPending}
              onClick={handleSetDefault}
            >
              {isPending ? "Updating…" : "Set Default"}
            </Button>
          ) : null}

          {!isEditing ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPending}
              onClick={() => {
                setDraftLabel(resume.label);
                setActionError(null);
                setIsEditing(true);
              }}
            >
              Rename
            </Button>
          ) : null}

          <ResumeDeleteForm
            resumeId={resume.id}
            label={resume.label}
            isDefault={resume.isDefault}
            hasOtherResumes={hasOtherResumes}
          />
        </div>
      </div>
    </div>
  );
}

export function ResumeDeleteForm({
  resumeId,
  label,
  isDefault = false,
  hasOtherResumes = false,
}: {
  resumeId?: string;
  label?: string;
  isDefault?: boolean;
  hasOtherResumes?: boolean;
}) {
  const confirmMessage = label
    ? isDefault && hasOtherResumes
      ? `Delete "${label}"? Your most recently updated remaining resume will become the new default.`
      : `Delete resume version "${label}"?`
    : "Delete your uploaded resume?";

  return (
    <form
      action={deleteResume}
      onSubmit={(event) => {
        if (!window.confirm(confirmMessage)) {
          event.preventDefault();
        }
      }}
    >
      {resumeId ? (
        <input type="hidden" name="resumeId" value={resumeId} />
      ) : null}
      <SubmitButton
        variant="destructive"
        size="sm"
        pendingLabel="Deleting…"
      >
        Delete
      </SubmitButton>
    </form>
  );
}
