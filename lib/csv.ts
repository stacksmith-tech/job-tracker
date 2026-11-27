export const APPLICATION_CSV_COLUMNS = [
  "id",
  "company",
  "role",
  "url",
  "status",
  "notes",
  "appliedAt",
  "createdAt",
  "updatedAt",
] as const;

export type ApplicationCsvColumn = (typeof APPLICATION_CSV_COLUMNS)[number];

const FORMULA_INJECTION_RE = /^ *[=+\-@\t\r]/;
const PLAIN_NEGATIVE_NUMBER_RE = /^ *-\d+(?:\.\d+)?$/;

export function neutralizeCsvFormula(text: string): string {
  if (!text) return text;
  if (
    FORMULA_INJECTION_RE.test(text) &&
    !PLAIN_NEGATIVE_NUMBER_RE.test(text)
  ) {
    return `'${text}`;
  }
  return text;
}

export function csvField(value: string | Date | null | undefined) {
  if (value == null) return "";
  const raw = value instanceof Date ? value.toISOString() : String(value);
  const text = neutralizeCsvFormula(raw);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function toCsv(
  rows: Array<Array<string | Date | null | undefined>>
) {
  return rows.map((row) => row.map(csvField).join(",")).join("\r\n") + "\r\n";
}

export function parseCsv(text: string): string[][] {
  let input = text;
  if (input.charCodeAt(0) === 0xfeff) {
    input = input.slice(1);
  }

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    const next = input[i + 1];

    if (inQuotes) {
      if (char === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      continue;
    }

    if (char === ",") {
      row.push(field);
      field = "";
      continue;
    }

    if (char === "\n" || char === "\r") {
      if (char === "\r" && next === "\n") {
        i += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      continue;
    }

    field += char;
  }

  if (inQuotes) {
    throw new Error("CSV has an unclosed quote.");
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}
