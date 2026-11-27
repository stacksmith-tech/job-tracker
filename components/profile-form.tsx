"use client";

import { useActionState, useEffect, useState } from "react";
import { Mail } from "lucide-react";
import {
  parseResume,
  saveProfile,
  type ParseResumeState,
} from "@/app/actions/profile";
import { SubmitButton } from "@/components/submit-button";
import { useToast } from "@/components/toast-provider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { ParsedProfile } from "@/lib/resume-profile";
import { emptyParsedProfile } from "@/lib/resume-profile";

export type ProfileResumeOption = {
  id: string;
  label: string;
  fileName: string;
  isDefault: boolean;
};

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
  resumes = [],
  accountEmail = null,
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
    weeklyDigestOptIn?: boolean;
    lastDigestSentAt?: string | Date | null;
  } | null;
  hasResume: boolean;
  resumes?: ProfileResumeOption[];
  accountEmail?: string | null;
}) {
  const [parseState, parseAction] = useActionState<ParseResumeState, FormData>(
    parseResume,
    {}
  );
  const [saveState, saveAction] = useActionState(saveProfile, {});
  const toast = useToast();

  const [fields, setFields] = useState<ProfileFormValues>(() =>
    toFormValues(fromSaved(saved))
  );
  const [weeklyDigestOptIn, setWeeklyDigestOptIn] = useState<boolean>(() =>
    Boolean(saved?.weeklyDigestOptIn)
  );
  const defaultResumeId =
    resumes.find((r) => r.isDefault)?.id ?? resumes[0]?.id ?? "";
  const [selectedResumeId, setSelectedResumeId] =
    useState<string>(defaultResumeId);
  const [showParsedNotice, setShowParsedNotice] = useState(false);

  const effectiveSelectedResumeId = resumes.some(
    (r) => r.id === selectedResumeId
  )
    ? selectedResumeId
    : defaultResumeId;
  const canParse = hasResume || resumes.length > 0;
  const digestEmail = fields.email.trim() || accountEmail?.trim() || null;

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
      <form action={parseAction} className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-end gap-2">
          {effectiveSelectedResumeId ? (
            <input
              type="hidden"
              name="resumeId"
              value={effectiveSelectedResumeId}
            />
          ) : null}
          {resumes.length >= 2 ? (
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:max-w-xs">
              <Label htmlFor="parse-resume-id" className="text-xs">
                Resume version to parse
              </Label>
              <Select
                value={effectiveSelectedResumeId}
                onValueChange={(next) => {
                  if (next) setSelectedResumeId(next);
                }}
              >
                <SelectTrigger id="parse-resume-id" className="w-full">
                  <SelectValue>
                    {(() => {
                      const selected = resumes.find(
                        (r) => r.id === effectiveSelectedResumeId
                      );
                      return selected
                        ? `${selected.label}${selected.isDefault ? " (Default)" : ""} — ${selected.fileName}`
                        : "Select resume";
                    })()}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {resumes.map((resume) => (
                    <SelectItem key={resume.id} value={resume.id}>
                      {resume.label}
                      {resume.isDefault ? " (Default)" : ""} — {resume.fileName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <SubmitButton
            variant="outline"
            pendingLabel="Parsing…"
            disabled={!canParse}
          >
            Parse from resume
          </SubmitButton>
        </div>
        {!canParse ? (
          <p className="text-sm text-muted-foreground">
            Upload a resume first to parse it.
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Local heuristics only (no AI). PDF and .docx.
            {resumes.length === 1
              ? ` Parsing "${resumes[0].label}" (${resumes[0].fileName}).`
              : null}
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
          Parsed automatically
          {parseState.parsedResumeLabel
            ? ` from "${parseState.parsedResumeLabel}"`
            : ""}
          {" "}— please check before saving.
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

        <div
          id="weekly-digest"
          className="rounded-xl border bg-muted/25 p-3.5 sm:p-4"
        >
          <label
            htmlFor="weeklyDigestOptIn"
            className="flex cursor-pointer items-start gap-3"
          >
            <input
              id="weeklyDigestOptIn"
              name="weeklyDigestOptIn"
              type="checkbox"
              value="true"
              checked={weeklyDigestOptIn}
              onChange={(event) => setWeeklyDigestOptIn(event.target.checked)}
              className="mt-0.5 size-4 rounded border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <span className="flex flex-col gap-1">
              <span className="inline-flex items-center gap-1.5 text-sm font-medium leading-none text-foreground">
                <Mail className="size-3.5 text-muted-foreground" />
                Weekly Radar Email Digest
              </span>
              <span className="text-xs leading-relaxed text-muted-foreground">
                Receive a Monday morning email summarizing upcoming interviews,
                overdue follow-ups, and stale roles. Skipped automatically when
                your pipeline has no actionable items.
                {digestEmail ? ` Delivered to ${digestEmail}.` : ""}
              </span>
            </span>
          </label>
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
