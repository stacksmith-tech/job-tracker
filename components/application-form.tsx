"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import type { ApplicationStatus, WorkMode } from "@prisma/client";
import { Calendar, Sparkles, Wand2 } from "lucide-react";
import type { ApplicationFormState } from "@/app/actions/applications";
import {
  importJobFromUrl,
  type ImportJobUrlResult,
} from "@/app/actions/import-url";
import {
  APPLICATION_STATUSES,
  statusLabel,
  toDateInputValue,
} from "@/lib/application-status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SubmitButton } from "@/components/submit-button";

export type ResumeOption = {
  id: string;
  label: string;
  fileName: string;
  isDefault: boolean;
};

type WorkModeOptionValue = WorkMode | "UNSPECIFIED";

const WORK_MODE_OPTIONS: ReadonlyArray<{
  value: WorkModeOptionValue;
  label: string;
}> = [
  { value: "UNSPECIFIED", label: "Unspecified" },
  { value: "REMOTE", label: "Remote" },
  { value: "HYBRID", label: "Hybrid" },
  { value: "ONSITE", label: "On-site" },
];

const WORK_MODE_LABELS: Record<WorkModeOptionValue, string> = {
  UNSPECIFIED: "Unspecified",
  REMOTE: "Remote",
  HYBRID: "Hybrid",
  ONSITE: "On-site",
};

type ApplicationFormValues = {
  company?: string;
  role?: string;
  url?: string | null;
  notes?: string | null;
  status?: ApplicationStatus;
  appliedAt?: Date | null;
  resumeId?: string | null;
  location?: string | null;
  workMode?: WorkMode | null;
  salaryRange?: string | null;
  interviewAt?: Date | string | null;
  interviewRound?: string | null;
};

const emptySubscribe = () => () => {};

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

function tzOffsetForLocalDateTime(localValue: string): string {
  if (!localValue) return "";
  const parsed = new Date(localValue);
  if (Number.isNaN(parsed.getTime())) return "";
  return String(parsed.getTimezoneOffset());
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}

export function ApplicationForm({
  action,
  values,
  submitLabel,
  footer,
  resumes,
  currentResume,
  enableUrlImport = false,
}: {
  action: (
    state: ApplicationFormState,
    formData: FormData
  ) => Promise<ApplicationFormState>;
  values?: ApplicationFormValues;
  submitLabel: string;
  footer?: ReactNode;
  resumes?: ResumeOption[];
  currentResume?: { id: string; fileName: string } | null;
  enableUrlImport?: boolean;
}) {
  const [state, formAction] = useActionState(action, {});
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const fieldErrors = state.fieldErrors ?? {};

  const resumeOptions: ResumeOption[] =
    resumes ??
    (currentResume
      ? [
          {
            id: currentResume.id,
            label: "Default",
            fileName: currentResume.fileName,
            isDefault: true,
          },
        ]
      : []);

  const initialResumeId = (() => {
    if (values !== undefined) {
      if (
        values.resumeId &&
        resumeOptions.some((item) => item.id === values.resumeId)
      ) {
        return values.resumeId;
      }
      return "NONE";
    }
    const preferred =
      resumeOptions.find((item) => item.isDefault) ?? resumeOptions[0];
    return preferred?.id ?? "NONE";
  })();

  const [company, setCompany] = useState(values?.company ?? "");
  const [role, setRole] = useState(values?.role ?? "");
  const [url, setUrl] = useState(values?.url ?? "");
  const [status, setStatus] = useState<ApplicationStatus>(
    values?.status ?? "WISHLIST"
  );
  const [appliedAt, setAppliedAt] = useState(
    toDateInputValue(values?.appliedAt ?? null)
  );
  const [location, setLocation] = useState(values?.location ?? "");
  const [workMode, setWorkMode] = useState<WorkModeOptionValue>(
    values?.workMode ?? "UNSPECIFIED"
  );
  const [salaryRange, setSalaryRange] = useState(values?.salaryRange ?? "");
  const [interviewAtOverride, setInterviewAtOverride] = useState<string | null>(
    null
  );
  const [interviewRound, setInterviewRound] = useState(
    values?.interviewRound ?? ""
  );
  const [resumeId, setResumeId] = useState<string>(initialResumeId);
  const [importUrl, setImportUrl] = useState("");
  const [importFeedback, setImportFeedback] =
    useState<ImportJobUrlResult | null>(null);
  const [isImporting, startImportTransition] = useTransition();
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const initialInterviewIso =
    values?.interviewAt instanceof Date
      ? values.interviewAt.toISOString()
      : typeof values?.interviewAt === "string"
        ? values.interviewAt
        : "";

  const defaultInterviewAt = (() => {
    if (!isClient || !initialInterviewIso) return "";
    const parsed = new Date(initialInterviewIso);
    return Number.isNaN(parsed.getTime())
      ? ""
      : toLocalDateTimeInputValue(parsed);
  })();

  const interviewAt =
    interviewAtOverride !== null ? interviewAtOverride : defaultInterviewAt;
  const interviewTzOffset = isClient
    ? tzOffsetForLocalDateTime(interviewAt)
    : "";

  function handleInterviewAtChange(nextValue: string) {
    setInterviewAtOverride(nextValue);
  }

  function handleUrlImport() {
    if (!importUrl.trim()) return;
    setImportFeedback(null);
    startImportTransition(async () => {
      const result = await importJobFromUrl(importUrl);
      setImportFeedback(result);
      if (result.ok) {
        setCompany(result.company);
        setRole(result.role);
        setUrl(result.url);
        if (result.location) setLocation(result.location);
        if (result.workMode) setWorkMode(result.workMode);
        if (result.salaryRange) setSalaryRange(result.salaryRange);
      }
    });
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (event.defaultPrevented) return;
      // Don't navigate away while a popup, select menu, or dialog is open.
      if (
        document.querySelector(
          '[role="dialog"], [role="menu"], [data-slot="select-content"][data-open]'
        )
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      // On the detail page, ignore Escape while typing in unrelated sections (e.g. Notes or Radar draft).
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable) &&
        containerRef.current &&
        !containerRef.current.contains(target)
      ) {
        return;
      }
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        target.blur();
      }
      router.push("/applications");
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router]);

  return (
    <div ref={containerRef} className="flex flex-col gap-5">
      {enableUrlImport ? (
        <div className="flex flex-col gap-2.5 rounded-lg border bg-muted/30 p-3.5">
          <Label
            htmlFor="import-job-url"
            className="flex items-center gap-1.5 text-xs font-medium"
          >
            <Wand2 aria-hidden="true" className="size-3.5" />
            <span>Auto-fill from job URL</span>
          </Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id="import-job-url"
              type="url"
              value={importUrl}
              onChange={(event) => setImportUrl(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  handleUrlImport();
                }
              }}
              placeholder="Paste Greenhouse, Lever, Ashby, or any public job link…"
              className="flex-1 bg-background"
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isImporting || !importUrl.trim()}
              onClick={handleUrlImport}
            >
              {isImporting ? "Fetching…" : "Auto-fill"}
            </Button>
          </div>
          {importFeedback && !importFeedback.ok ? (
            <p role="alert" className="text-xs text-destructive">
              {importFeedback.error}
            </p>
          ) : null}
          {importFeedback && importFeedback.ok ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-emerald-700 dark:text-emerald-300">
                Imported from {importFeedback.source}
                {importFeedback.location ? ` · ${importFeedback.location}` : ""}
                {importFeedback.workMode
                  ? ` · ${WORK_MODE_LABELS[importFeedback.workMode]}`
                  : ""}
                {importFeedback.salaryRange
                  ? ` · ${importFeedback.salaryRange}`
                  : ""}
              </span>
              {importFeedback.matchScore !== null ? (
                <Badge
                  variant="outline"
                  className="border-emerald-500/35 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                >
                  <Sparkles className="mr-1 size-3" />
                  {importFeedback.matchScore}% profile match
                </Badge>
              ) : null}
              {importFeedback.matchedSkills.slice(0, 6).map((skill) => (
                <Badge key={skill} variant="secondary">
                  {skill}
                </Badge>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <form action={formAction} className="flex flex-col gap-4">
        <input
          type="hidden"
          name="interviewTzOffset"
          value={interviewTzOffset}
        />

        {state.error && !state.fieldErrors ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {state.error}
          </p>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="company">
              Company{" "}
              <span aria-hidden="true" className="text-destructive">
                *
              </span>
            </Label>
            <Input
              id="company"
              name="company"
              autoComplete="organization"
              placeholder="Acme"
              aria-required="true"
              value={company}
              onChange={(event) => setCompany(event.target.value)}
              aria-invalid={Boolean(fieldErrors.company)}
              aria-describedby={
                fieldErrors.company ? "company-error" : undefined
              }
            />
            <FieldError id="company-error" message={fieldErrors.company} />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="role">
              Role{" "}
              <span aria-hidden="true" className="text-destructive">
                *
              </span>
            </Label>
            <Input
              id="role"
              name="role"
              placeholder="Software Engineer"
              aria-required="true"
              value={role}
              onChange={(event) => setRole(event.target.value)}
              aria-invalid={Boolean(fieldErrors.role)}
              aria-describedby={fieldErrors.role ? "role-error" : undefined}
            />
            <FieldError id="role-error" message={fieldErrors.role} />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="url">Job URL</Label>
          <Input
            id="url"
            name="url"
            type="url"
            placeholder="https://example.com/jobs/123"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="status">Status</Label>
            <Select
              name="status"
              value={status}
              onValueChange={(next) => {
                if (next) setStatus(next as ApplicationStatus);
              }}
            >
              <SelectTrigger
                id="status"
                className="w-full"
                aria-invalid={Boolean(fieldErrors.status)}
                aria-describedby={
                  fieldErrors.status ? "status-error" : undefined
                }
              >
                <SelectValue>{statusLabel(status)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {APPLICATION_STATUSES.map((item) => (
                  <SelectItem key={item} value={item}>
                    {statusLabel(item)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError id="status-error" message={fieldErrors.status} />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="appliedAt">Applied date</Label>
            <Input
              id="appliedAt"
              name="appliedAt"
              type="date"
              value={appliedAt}
              onChange={(event) => setAppliedAt(event.target.value)}
              aria-invalid={Boolean(fieldErrors.appliedAt)}
              aria-describedby={
                fieldErrors.appliedAt ? "appliedAt-error" : undefined
              }
            />
            <FieldError id="appliedAt-error" message={fieldErrors.appliedAt} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="location">Location</Label>
            <Input
              id="location"
              name="location"
              maxLength={120}
              placeholder="e.g. San Francisco, CA or Remote (US)"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="workMode">Work mode</Label>
            <Select
              name="workMode"
              value={workMode}
              onValueChange={(next) => {
                if (next) setWorkMode(next as WorkModeOptionValue);
              }}
            >
              <SelectTrigger
                id="workMode"
                className="w-full"
                aria-invalid={Boolean(fieldErrors.workMode)}
                aria-describedby={
                  fieldErrors.workMode ? "workMode-error" : undefined
                }
              >
                <SelectValue>{WORK_MODE_LABELS[workMode]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {WORK_MODE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError id="workMode-error" message={fieldErrors.workMode} />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="salaryRange">Salary range</Label>
          <Input
            id="salaryRange"
            name="salaryRange"
            maxLength={80}
            placeholder="e.g. $150k – $180k"
            value={salaryRange}
            onChange={(event) => setSalaryRange(event.target.value)}
          />
        </div>

        <div className="rounded-lg border bg-muted/20 p-3.5">
          <div className="mb-3 flex items-center gap-1.5 text-xs font-medium text-foreground">
            <Calendar aria-hidden="true" className="size-3.5 text-sky-600 dark:text-sky-400" />
            <span>Interview schedule (optional)</span>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="interviewAt">Interview date &amp; time</Label>
              <Input
                id="interviewAt"
                name="interviewAt"
                type="datetime-local"
                value={interviewAt}
                onChange={(event) => handleInterviewAtChange(event.target.value)}
                aria-invalid={Boolean(fieldErrors.interviewAt)}
                aria-describedby={
                  fieldErrors.interviewAt ? "interviewAt-error" : undefined
                }
                className="bg-background"
              />
              <FieldError
                id="interviewAt-error"
                message={fieldErrors.interviewAt}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="interviewRound">Interview round</Label>
              <Input
                id="interviewRound"
                name="interviewRound"
                maxLength={60}
                placeholder="e.g. Phone Screen, Technical, Onsite"
                value={interviewRound}
                onChange={(event) => setInterviewRound(event.target.value)}
                className="bg-background"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="resumeId">Resume version</Label>
          {resumeOptions.length > 0 ? (
            <>
              <input type="hidden" name="resumeId" value={resumeId} />
              <Select
                value={resumeId}
                onValueChange={(next) => {
                  if (next) setResumeId(next);
                }}
              >
                <SelectTrigger id="resumeId" className="w-full">
                  <SelectValue>
                    {(() => {
                      const selected = resumeOptions.find(
                        (item) => item.id === resumeId
                      );
                      return selected
                        ? `${selected.label} — ${selected.fileName}${selected.isDefault ? " (Default)" : ""}`
                        : "None";
                    })()}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">None</SelectItem>
                  {resumeOptions.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.label} — {item.fileName}
                      {item.isDefault ? " (Default)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              No resume uploaded. Add one in Resume settings to attach it here.
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          {footer}
          <SubmitButton pendingLabel="Saving…">{submitLabel}</SubmitButton>
        </div>
      </form>
    </div>
  );
}
