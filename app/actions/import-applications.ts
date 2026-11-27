"use server";

import { revalidatePath } from "next/cache";
import type { WorkMode } from "@prisma/client";
import { parseApplicationStatus } from "@/lib/application-status";
import type { ApplicationCsvExportColumn } from "@/lib/applications-csv";
import { requireUserId } from "@/lib/current-user";
import { parseCsv } from "@/lib/csv";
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

const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseOptionalDate(
  value: string,
  label: string
): { ok: true; date: Date | null } | { ok: false; error: string } {
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, date: null };
  const dateOnly = ISO_DATE_ONLY_RE.exec(trimmed);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      return { ok: false, error: `${label} is not a valid date.` };
    }
    return { ok: true, date: parsed };
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return { ok: false, error: `${label} is not a valid date.` };
  }
  return { ok: true, date: parsed };
}

function parseOptionalWorkMode(
  value: string
): { ok: true; workMode: WorkMode | null } | { ok: false; error: string } {
  const compact = value.trim().toUpperCase().replace(/[^A-Z]/g, "");
  if (!compact || compact === "UNSPECIFIED") {
    return { ok: true, workMode: null };
  }
  if (compact === "REMOTE" || compact === "HYBRID" || compact === "ONSITE") {
    return { ok: true, workMode: compact };
  }
  return {
    ok: false,
    error: `Invalid workMode "${value.trim()}". Use REMOTE, HYBRID, or ONSITE.`,
  };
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
  column: ApplicationCsvExportColumn | "userid"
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

    const hasLocation = index.has("location");
    const hasWorkMode = index.has("workmode");
    const hasSalaryRange = index.has("salaryrange");
    const hasInterviewAt = index.has("interviewat");
    const hasInterviewRound = index.has("interviewround");

    const location = hasLocation
      ? cell(row, index, "location").trim().slice(0, 120) || null
      : undefined;
    const salaryRange = hasSalaryRange
      ? cell(row, index, "salaryRange").trim().slice(0, 80) || null
      : undefined;
    const interviewRound = hasInterviewRound
      ? cell(row, index, "interviewRound").trim().slice(0, 60) || null
      : undefined;

    let workMode: WorkMode | null | undefined = undefined;
    if (hasWorkMode) {
      const parsedWorkMode = parseOptionalWorkMode(cell(row, index, "workMode"));
      if (!parsedWorkMode.ok) {
        errors.push({ row: rowNumber, reason: parsedWorkMode.error });
        continue;
      }
      workMode = parsedWorkMode.workMode;
    }

    let interviewAt: Date | null | undefined = undefined;
    if (hasInterviewAt) {
      const parsedInterview = parseOptionalDate(
        cell(row, index, "interviewAt"),
        "interviewAt"
      );
      if (!parsedInterview.ok) {
        errors.push({ row: rowNumber, reason: parsedInterview.error });
        continue;
      }
      interviewAt = parsedInterview.date;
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
        ...(hasLocation ? { location } : {}),
        ...(hasWorkMode ? { workMode } : {}),
        ...(hasSalaryRange ? { salaryRange } : {}),
        ...(hasInterviewAt ? { interviewAt } : {}),
        ...(hasInterviewRound ? { interviewRound } : {}),
      },
    });
  }

  const result = await importValidatedRows(userId, valid);
  const skipped = errors.length + result.skipped;
  const allErrors = [...errors, ...result.errors];

  revalidatePath("/applications");
  revalidatePath("/applications/board");
  revalidatePath("/applications/radar");
  revalidatePath("/applications/analytics");

  return {
    created: result.created,
    updated: result.updated,
    skipped,
    errors: allErrors,
  };
}
