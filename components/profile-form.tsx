"use client";

import { useActionState, useEffect, useState } from "react";
import { parseResume, saveProfile } from "@/app/actions/profile";
import { SubmitButton } from "@/components/submit-button";
import { useToast } from "@/components/toast-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ParsedProfile } from "@/lib/resume-profile";
import { emptyParsedProfile } from "@/lib/resume-profile";

type ProfileFormValues = {
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
  linkedinUrl: string;
  githubUrl: string;
  skills: string;
  summary: string;
};

function toFormValues(profile: ParsedProfile): ProfileFormValues {
  return {
    fullName: profile.fullName ?? "",
    headline: profile.headline ?? "",
    email: profile.email ?? "",
    phone: profile.phone ?? "",
    location: profile.location ?? "",
    linkedinUrl: profile.linkedinUrl ?? "",
    githubUrl: profile.githubUrl ?? "",
    skills: (profile.skills ?? []).join(", "),
    summary: profile.summary ?? "",
  };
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
  const toast = useToast();

  const [fields, setFields] = useState<ProfileFormValues>(() =>
    toFormValues(fromSaved(saved))
  );
  const [showParsedNotice, setShowParsedNotice] = useState(false);

  const [prevSuggestions, setPrevSuggestions] = useState(parseState.suggestions);
  if (parseState.suggestions && parseState.suggestions !== prevSuggestions) {
    setPrevSuggestions(parseState.suggestions);
    setFields(toFormValues(parseState.suggestions));
    setShowParsedNotice(true);
  }

  const [prevSaveState, setPrevSaveState] = useState(saveState);
  if (saveState !== prevSaveState) {
    setPrevSaveState(saveState);
    if (saveState.saved) {
      setShowParsedNotice(false);
    }
  }

  useEffect(() => {
    if (saveState.saved) {
      toast.success("Profile saved");
    } else if (saveState.error) {
      toast.error(saveState.error);
    }
  }, [saveState, toast]);

  function updateField<K extends keyof ProfileFormValues>(
    key: K,
    value: string
  ) {
    setFields((prev) => ({ ...prev, [key]: value }));
  }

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

      {showParsedNotice ? (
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
        <p
          role="status"
          className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-300"
        >
          Profile saved.
        </p>
      ) : null}

      <form action={saveAction} className="flex flex-col gap-4">
        <Field
          id="fullName"
          label="Full name"
          autoComplete="name"
          value={fields.fullName}
          onChange={(val) => updateField("fullName", val)}
        />
        <Field
          id="headline"
          label="Headline"
          value={fields.headline}
          onChange={(val) => updateField("headline", val)}
          placeholder="Software Engineer"
        />
        <Field
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          value={fields.email}
          onChange={(val) => updateField("email", val)}
        />
        <Field
          id="phone"
          label="Phone"
          type="tel"
          autoComplete="tel"
          value={fields.phone}
          onChange={(val) => updateField("phone", val)}
        />
        <Field
          id="location"
          label="Location"
          value={fields.location}
          onChange={(val) => updateField("location", val)}
          placeholder="Seattle, WA"
        />
        <Field
          id="linkedinUrl"
          label="LinkedIn"
          type="url"
          value={fields.linkedinUrl}
          onChange={(val) => updateField("linkedinUrl", val)}
          placeholder="https://linkedin.com/in/your-handle"
        />
        <Field
          id="githubUrl"
          label="GitHub"
          type="url"
          value={fields.githubUrl}
          onChange={(val) => updateField("githubUrl", val)}
          placeholder="https://github.com/your-handle"
        />
        <div className="flex flex-col gap-2">
          <Label htmlFor="skills">Skills</Label>
          <Input
            id="skills"
            name="skills"
            value={fields.skills}
            onChange={(event) => updateField("skills", event.target.value)}
            placeholder="TypeScript, React, PostgreSQL"
            aria-describedby="skills-help"
          />
          <p id="skills-help" className="text-xs text-muted-foreground">
            Comma-separated. Parsed from a Skills heading when present.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="summary">Summary</Label>
          <Textarea
            id="summary"
            name="summary"
            value={fields.summary}
            onChange={(event) => updateField("summary", event.target.value)}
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
  value,
  onChange,
  type = "text",
  placeholder,
  autoComplete,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  autoComplete?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={id}
        type={type}
        autoComplete={autoComplete}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
      />
    </div>
  );
}
