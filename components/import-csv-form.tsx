"use client";

import { useActionState, useEffect, useState } from "react";
import {
  Download,
  FileSpreadsheet,
  FileUp,
  HelpCircle,
  X,
} from "lucide-react";
import { importApplications } from "@/app/actions/import-applications";
import { Button, buttonVariants } from "@/components/ui/button";
import { SubmitButton } from "@/components/submit-button";
import { useToast } from "@/components/toast-provider";

export function ImportCsvForm() {
  const [state, action] = useActionState(importApplications, {});
  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const toast = useToast();

  const hasResult =
    state.created != null ||
    state.updated != null ||
    state.skipped != null ||
    (state.errors && state.errors.length > 0);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (state.error) {
      toast.error(state.error);
    } else if (state.created != null || state.updated != null) {
      toast.success(
        `CSV imported: ${state.created ?? 0} created, ${state.updated ?? 0} updated`
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
      >
        <FileSpreadsheet className="size-3.5" />
        <span>Import / Export</span>
      </Button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="csv-dialog-title"
            className="flex w-full max-w-md flex-col gap-4 rounded-2xl border bg-background p-5 shadow-2xl animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="csv-dialog-title"
                  className="text-base font-semibold tracking-tight"
                >
                  Import &amp; Export CSV
                </h2>
                <p className="text-xs text-muted-foreground">
                  Export active rows or upload a CSV to bulk-create and update
                  applications.
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setOpen(false)}
                aria-label="Close CSV dialog"
              >
                <X className="size-4" />
              </Button>
            </div>

            <form action={action} className="flex flex-col gap-3">
              <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed bg-muted/30 px-4 py-6 text-center transition-colors hover:border-foreground/30 hover:bg-muted/50">
                <FileUp className="size-5 text-muted-foreground" />
                <span className="text-sm font-medium">
                  {fileName ?? "Choose a .csv file to upload"}
                </span>
                <span className="text-xs text-muted-foreground">
                  Matching IDs update existing rows; new rows are created.
                </span>
                <input
                  name="file"
                  type="file"
                  accept=".csv,text/csv"
                  required
                  className="sr-only"
                  onChange={(event) => {
                    const picked = event.target.files?.[0]?.name ?? null;
                    setFileName(picked);
                  }}
                />
              </label>

              <div className="flex items-center justify-end gap-2">
                <SubmitButton pendingLabel="Importing…" disabled={!fileName}>
                  Import CSV
                </SubmitButton>
              </div>
            </form>

            {state.error ? (
              <p
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                {state.error}
              </p>
            ) : null}

            {hasResult ? (
              <div className="rounded-lg border bg-muted/30 p-3 text-xs">
                <p className="font-medium">
                  Created {state.created ?? 0}, updated {state.updated ?? 0},
                  skipped {state.skipped ?? 0}.
                </p>
                {state.errors && state.errors.length > 0 ? (
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-destructive">
                    {state.errors.map((item) => (
                      <li key={`${item.row}-${item.reason}`}>
                        Row {item.row}: {item.reason}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a
                href="/applications/export"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Download className="size-3.5" />
                Export active CSV
              </a>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a
                href="/applications/import/template"
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                <HelpCircle className="size-3.5" />
                Download template
              </a>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
