"use client";

import { CircleHelp } from "lucide-react";
import { useActionState } from "react";
import { importApplications } from "@/app/actions/import-applications";
import { ExportCsvButton } from "@/components/export-csv-button";
import { buttonVariants } from "@/components/ui/button";
import { SubmitButton } from "@/components/submit-button";

export function ImportCsvForm() {
  const [state, action] = useActionState(importApplications, {});
  const hasResult =
    state.created != null ||
    state.updated != null ||
    state.skipped != null ||
    (state.errors && state.errors.length > 0);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <form action={action} className="flex flex-wrap items-end gap-2">
          <input
            name="file"
            type="file"
            accept=".csv,text/csv"
            required
            className="max-w-56 text-sm file:mr-2 file:rounded-md file:border file:border-border file:bg-background file:px-2 file:py-1"
          />
          <SubmitButton pendingLabel="Importing…">Import CSV</SubmitButton>
        </form>
        <ExportCsvButton />
        {/* File download — <Link> would client-navigate instead of saving the CSV. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a
          href="/applications/import/template"
          title="Download a header-only CSV template (same columns as export)"
          aria-label="Download CSV template"
          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
        >
          <CircleHelp />
        </a>
      </div>

      {state.error ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {state.error}
        </p>
      ) : null}

      {hasResult ? (
        <div className="rounded-lg border p-3 text-sm">
          <p>
            Created {state.created ?? 0}, updated {state.updated ?? 0}, skipped{" "}
            {state.skipped ?? 0}.
          </p>
          {state.errors && state.errors.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-destructive">
              {state.errors.map((item) => (
                <li key={`${item.row}-${item.reason}`}>
                  Row {item.row}: {item.reason}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
