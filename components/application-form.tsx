"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import type { ApplicationStatus } from "@prisma/client";
import type { ApplicationFormState } from "@/app/actions/applications";
import {
  APPLICATION_STATUSES,
  statusLabel,
  toDateInputValue,
} from "@/lib/application-status";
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
import { Textarea } from "@/components/ui/textarea";

type ApplicationFormValues = {
  company?: string;
  role?: string;
  url?: string | null;
  notes?: string | null;
  status?: ApplicationStatus;
  appliedAt?: Date | null;
  resumeId?: string | null;
};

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
  currentResume,
}: {
  action: (
    state: ApplicationFormState,
    formData: FormData
  ) => Promise<ApplicationFormState>;
  values?: ApplicationFormValues;
  submitLabel: string;
  footer?: ReactNode;
  currentResume?: { id: string; fileName: string } | null;
}) {
  const [state, formAction] = useActionState(action, {});
  const router = useRouter();
  const status = values?.status ?? "WISHLIST";
  const fieldErrors = state.fieldErrors ?? {};

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        target.blur();
      }
      router.push("/applications");
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router]);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {state.error && !state.fieldErrors ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {state.error}
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        <Label htmlFor="company">Company</Label>
        <Input
          id="company"
          name="company"
          autoComplete="organization"
          placeholder="Acme"
          defaultValue={values?.company ?? ""}
          aria-invalid={Boolean(fieldErrors.company)}
          aria-describedby={fieldErrors.company ? "company-error" : undefined}
        />
        <FieldError id="company-error" message={fieldErrors.company} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="role">Role</Label>
        <Input
          id="role"
          name="role"
          placeholder="Software Engineer"
          defaultValue={values?.role ?? ""}
          aria-invalid={Boolean(fieldErrors.role)}
          aria-describedby={fieldErrors.role ? "role-error" : undefined}
        />
        <FieldError id="role-error" message={fieldErrors.role} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="url">Job URL</Label>
        <Input
          id="url"
          name="url"
          type="url"
          placeholder="https://example.com/jobs/123"
          defaultValue={values?.url ?? ""}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="status">Status</Label>
        <Select name="status" defaultValue={status} key={status}>
          <SelectTrigger
            id="status"
            className="w-full"
            aria-invalid={Boolean(fieldErrors.status)}
          >
            <SelectValue />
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
          defaultValue={toDateInputValue(values?.appliedAt ?? null)}
          aria-invalid={Boolean(fieldErrors.appliedAt)}
          aria-describedby={
            fieldErrors.appliedAt ? "appliedAt-error" : undefined
          }
        />
        <FieldError id="appliedAt-error" message={fieldErrors.appliedAt} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="notes">Notes</Label>
        <Textarea
          id="notes"
          name="notes"
          placeholder="Recruiter, referral, follow-up…"
          defaultValue={values?.notes ?? ""}
        />
      </div>

      {currentResume ? (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="attachResume"
            defaultChecked={Boolean(values?.resumeId)}
            className="mt-1"
          />
          <span>
            Use my current resume ({currentResume.fileName})
          </span>
        </label>
      ) : (
        <p className="text-sm text-muted-foreground">
          No resume uploaded. Add one in Resume settings to attach it here.
        </p>
      )}

      <div className="flex items-center justify-end gap-2 pt-2">
        {footer}
        <SubmitButton pendingLabel="Saving…">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
