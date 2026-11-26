import { postingUrl } from "@/lib/job-url";

export type InterviewIcsInput = {
  id: string;
  company: string;
  role: string;
  interviewAt: Date;
  interviewRound?: string | null;
  location?: string | null;
  url?: string | null;
  notes?: string | null;
  durationMinutes?: number;
  now?: Date;
};

const MAX_LINE_OCTETS = 75;
const DEFAULT_DURATION_MINUTES = 60;

function stripControlChars(input: string, preserveNewlines: boolean): string {
  // Remove NUL and ASCII control chars (except \n and \r when preserving newlines).
  if (preserveNewlines) {
    return input.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "");
  }
  return input.replace(/[\x00-\x1f\x7f]/g, "");
}

/**
 * Escapes RFC 5545 TEXT values (\, ;, ,, and line breaks).
 */
export function escapeIcsText(value: string): string {
  const cleaned = stripControlChars(value, true)
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
  return cleaned
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

/**
 * Formats a Date as an RFC 5545 UTC timestamp: YYYYMMDDTHHMMSSZ.
 */
export function formatIcsUtcDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

/**
 * Folds a single ICS content line to at most 75 UTF-8 octets per RFC 5545 §3.1,
 * never splitting multi-byte UTF-8 sequences.
 */
export function foldIcsLine(line: string): string {
  if (Buffer.byteLength(line, "utf8") <= MAX_LINE_OCTETS) {
    return line;
  }

  const lines: string[] = [];
  let current = "";
  let currentBytes = 0;

  for (const ch of line) {
    const chBytes = Buffer.byteLength(ch, "utf8");
    if (currentBytes + chBytes > MAX_LINE_OCTETS && current.length > 0) {
      lines.push(current);
      current = ` ${ch}`;
      currentBytes = 1 + chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }

  if (current.length > 0) {
    lines.push(current);
  }

  return lines.join("\r\n");
}

/**
 * Builds a safe ASCII `.ics` attachment filename from company and role.
 */
export function safeIcsFilename(company: string, role?: string | null): string {
  const parts = [company, role ?? ""]
    .map((part) =>
      part
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
    )
    .filter(Boolean);

  const combined = parts.join("-").slice(0, 64).replace(/-+$/g, "");
  const slug = combined || "interview";
  return `interview-${slug}.ics`;
}

/**
 * Builds an RFC 5545 iCalendar (`.ics`) document for a scheduled interview
 * with a 1-hour default duration and a 30-minute display reminder (`VALARM`).
 */
export function buildInterviewIcs(input: InterviewIcsInput): string {
  const start = input.interviewAt;
  if (!(start instanceof Date) || Number.isNaN(start.getTime())) {
    throw new Error("interviewAt must be a valid Date.");
  }

  const durationMinutes =
    typeof input.durationMinutes === "number" &&
    Number.isFinite(input.durationMinutes) &&
    input.durationMinutes > 0
      ? input.durationMinutes
      : DEFAULT_DURATION_MINUTES;

  const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
  const stamp = input.now ?? new Date();

  const company = input.company.trim() || "Company";
  const role = input.role.trim() || "Role";
  const round = input.interviewRound?.trim() || "";
  const location = input.location?.trim() || "";
  const safeUrl = input.url ? postingUrl(input.url) : null;
  const notes = input.notes?.trim() || "";

  const uidSafeId =
    stripControlChars(input.id, false)
      .replace(/[^a-zA-Z0-9._-]/g, "-")
      .slice(0, 80) || "event";

  const summary = round
    ? `${company} — ${round} (${role})`
    : `${company} Interview — ${role}`;

  const descriptionLines: string[] = [
    `Company: ${company}`,
    `Role: ${role}`,
  ];
  if (round) {
    descriptionLines.push(`Round: ${round}`);
  }
  if (location) {
    descriptionLines.push(`Location: ${location}`);
  }
  if (safeUrl) {
    descriptionLines.push(`Job Posting: ${safeUrl}`);
  }
  if (notes) {
    descriptionLines.push("", "Notes:", notes);
  }

  const rawLines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Job Tracker//Interview Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:interview-${uidSafeId}@job-tracker`,
    `DTSTAMP:${formatIcsUtcDate(stamp)}`,
    `DTSTART:${formatIcsUtcDate(start)}`,
    `DTEND:${formatIcsUtcDate(end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
  ];

  if (location) {
    rawLines.push(`LOCATION:${escapeIcsText(location)}`);
  }
  if (safeUrl) {
    rawLines.push(`URL:${stripControlChars(safeUrl, false)}`);
  }

  rawLines.push(
    `DESCRIPTION:${escapeIcsText(descriptionLines.join("\n"))}`,
    "STATUS:CONFIRMED",
    "BEGIN:VALARM",
    "TRIGGER:-PT30M",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcsText(`Reminder: ${summary}`)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR"
  );

  return rawLines.map(foldIcsLine).join("\r\n") + "\r\n";
}
