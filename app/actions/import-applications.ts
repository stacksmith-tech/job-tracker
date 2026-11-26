"use server";

import { revalidatePath } from "next/cache";
import { parseApplicationStatus } from "@/lib/application-status";
import { requireUserId } from "@/lib/current-user";
import { parseCsv, type ApplicationCsvColumn } from "@/lib/csv";
import { importValidatedRows } from "@/lib/applications-store";
import { postingUrl } from "@/lib/job-url";

const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
const MAX_IMPORT_ROWS = 500;

export type ImportError = {
  row: number;
  reason: string;
};

export type ImportApplicationsState = {
  error?: string;
  created?: number;
  updated?: number;
  skipped?: number;
  errors?: ImportError[];
};

function parseOptionalDate(
  value: string,
  label: string
): { ok: true; date: Date | null } | { ok: false; error: string } {
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, date: null };
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return { ok: false, error: `${label} is not a valid date.` };
  }
  return { ok: true, date: parsed };
}

function headerIndex(header: string[]) {
  const map = new Map<string, number>();
  header.forEach((name, index) => {
    map.set(name.trim().toLowerCase(), index);
  });
  return map;
}

function cell(
  row: string[],
  index: Map<string, number>,
  column: ApplicationCsvColumn | "userid"
) {
  const i = index.get(column.toLowerCase());
  if (i == null || i >= row.length) return "";
  return row[i] ?? "";
}

export async function importApplications(
  _prev: ImportApplicationsState,
  formData: FormData
): Promise<ImportApplicationsState> {
  const userId = await requireUserId();
  const file = formData.get("file");

  if (!(file instanceof File) || file.size === 0) {
    return { error: "Choose a CSV file to import." };
  }

  if (file.size > MAX_IMPORT_BYTES) {
    return { error: "CSV must be 2 MB or smaller." };
  }

  const name = file.name || "applications.csv";
  if (!name.toLowerCase().endsWith(".csv") && file.type && file.type !== "text/csv") {
    return { error: "Only CSV files are allowed." };
  }

  let rows: string[][];
  try {
    rows = parseCsv(await file.text());
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : "Could not parse the CSV file.",
    };
  }

  if (rows.length === 0) {
    return { error: "CSV is empty." };
  }

  const index = headerIndex(rows[0]);
  for (const required of ["company", "role", "status"] as const) {
    if (!index.has(required)) {
      return {
        error: `CSV is missing required column "${required}". Download the template for the expected headers.`,
      };
    }
  }

  const dataRows = rows.slice(1);
  if (dataRows.length > MAX_IMPORT_ROWS) {
    return {
      error: `CSV has ${dataRows.length} data rows; the limit is ${MAX_IMPORT_ROWS}.`,
    };
  }

  const errors: ImportError[] = [];
  const valid: Parameters<typeof importValidatedRows>[1] = [];

  for (let i = 0; i < dataRows.length; i++) {
    const rowNumber = i + 2;
    const row = dataRows[i];
    const id = cell(row, index, "id").trim().slice(0, 64);
    const company = cell(row, index, "company").trim().slice(0, 200);
    const role = cell(row, index, "role").trim().slice(0, 200);
    const statusRaw = cell(row, index, "status");
    const statusValue = parseApplicationStatus(statusRaw);
    const rawUrl = cell(row, index, "url").trim().slice(0, 2000);
    const url = rawUrl ? postingUrl(rawUrl) : null;
    const notes = cell(row, index, "notes").trim().slice(0, 4000) || null;
    const appliedRaw = cell(row, index, "appliedAt");

    if (!company || !role) {
      errors.push({
        row: rowNumber,
        reason: "Company and role are required.",
      });
      continue;
    }

    if (rawUrl && !url) {
      errors.push({
        row: rowNumber,
        reason: "URL must be a valid http:// or https:// address.",
      });
      continue;
    }

    if (!statusValue) {
      errors.push({
        row: rowNumber,
        reason: `Invalid status "${statusRaw.trim() || "(empty)"}".`,
      });
      continue;
    }

    const applied = parseOptionalDate(appliedRaw, "appliedAt");
    if (!applied.ok) {
      errors.push({ row: rowNumber, reason: applied.error });
      continue;
    }

    valid.push({
      row: rowNumber,
      id,
      data: {
        company,
        role,
        url,
        notes,
        status: statusValue,
        appliedAt: applied.date,
      },
    });
  }

  const result = await importValidatedRows(userId, valid);
  const skipped = errors.length + result.skipped;
  const allErrors = [...errors, ...result.errors];

  revalidatePath("/applications");
  revalidatePath("/applications/board");
  revalidatePath("/applications/radar");

  return {
    created: result.created,
    updated: result.updated,
    skipped,
    errors: allErrors,
  };
}
