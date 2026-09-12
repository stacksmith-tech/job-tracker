"use client";

import { useActionState } from "react";
import { parseResume, saveProfile } from "@/app/actions/profile";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ParsedProfile } from "@/lib/resume-profile";
import { emptyParsedProfile } from "@/lib/resume-profile";

function skillsToInput(skills: string[] | null | undefined) {
  return (skills ?? []).join(", ");
}

function fromSaved(profile: {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  linkedinUrl: string | null;
  githubUrl: string | null;
  headline: string | null;
  summary: string | null;
  skills: string[];
} | null): ParsedProfile {
  if (!profile) return emptyParsedProfile();
  return {
    fullName: profile.fullName,
    email: profile.email,
    phone: profile.phone,
    location: profile.location,
    linkedinUrl: profile.linkedinUrl,
    githubUrl: profile.githubUrl,
    headline: profile.headline,
    summary: profile.summary,
    skills: profile.skills,
  };
}

export function ProfileForm({
  saved,
  hasResume,
}: {
  saved: {
    fullName: string | null;
    email: string | null;
    phone: string | null;
    location: string | null;
    linkedinUrl: string | null;
    githubUrl: string | null;
    headline: string | null;
    summary: string | null;
    skills: string[];
  } | null;
  hasResume: boolean;
}) {
  const [parseState, parseAction] = useActionState(parseResume, {});
  const [saveState, saveAction] = useActionState(saveProfile, {});
  const values = parseState.suggestions ?? fromSaved(saved);
  const formKey = parseState.suggestions
    ? `parsed:${values.email ?? ""}:${values.fullName ?? ""}:${values.skills.join(",")}`
    : "saved";

  return (
    <div className="flex flex-col gap-4">
      <form action={parseAction}>
        <SubmitButton
          variant="outline"
          pendingLabel="Parsing…"
          disabled={!hasResume}
        >
          Parse from resume
        </SubmitButton>
        {!hasResume ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Upload a resume first to parse it.
          </p>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">
            Local heuristics only (no AI). PDF and .docx.
          </p>
        )}
      </form>

      {parseState.error ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {parseState.error}
        </p>
      ) : null}

      {parseState.suggestions ? (
        <p
          role="status"
          className="rounded-lg border bg-muted/40 px-3 py-2 text-sm"
        >
          Parsed automatically — please check before saving.
        </p>
      ) : null}

      {saveState.error ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {saveState.error}
        </p>
      ) : null}

      {saveState.saved ? (
        <p role="status" className="text-sm text-muted-foreground">
          Profile saved.
        </p>
      ) : null}

      <form action={saveAction} key={formKey} className="flex flex-col gap-4">
        <Field
          id="fullName"
          label="Full name"
          defaultValue={values.fullName}
        />
        <Field
          id="headline"
          label="Headline"
          defaultValue={values.headline}
          placeholder="Software Engineer"
        />
        <Field
          id="email"
          label="Email"
          type="email"
          defaultValue={values.email}
        />
        <Field id="phone" label="Phone" defaultValue={values.phone} />
        <Field
          id="location"
          label="Location"
          defaultValue={values.location}
          placeholder="Seattle, WA"
        />
        <Field
          id="linkedinUrl"
          label="LinkedIn"
          type="url"
          defaultValue={values.linkedinUrl}
        />
        <Field
          id="githubUrl"
          label="GitHub"
          type="url"
          defaultValue={values.githubUrl}
        />
        <div className="flex flex-col gap-2">
          <Label htmlFor="skills">Skills</Label>
          <Input
            id="skills"
            name="skills"
            defaultValue={skillsToInput(values.skills)}
            placeholder="TypeScript, React, PostgreSQL"
          />
          <p className="text-xs text-muted-foreground">
            Comma-separated. Parsed from a Skills heading when present.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="summary">Summary</Label>
          <Textarea
            id="summary"
            name="summary"
            defaultValue={values.summary ?? ""}
            placeholder="Short professional summary"
          />
        </div>
        <div className="flex justify-end">
          <SubmitButton pendingLabel="Saving…">Save profile</SubmitButton>
        </div>
      </form>
    </div>
  );
}

function Field({
  id,
  label,
  defaultValue,
  type = "text",
  placeholder,
}: {
  id: string;
  label: string;
  defaultValue: string | null;
  type?: string;
  placeholder?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={id}
        type={type}
        defaultValue={defaultValue ?? ""}
        placeholder={placeholder}
      />
    </div>
  );
}
