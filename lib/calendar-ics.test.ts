import { describe, expect, it } from "vitest";
import {
  buildInterviewIcs,
  escapeIcsText,
  foldIcsLine,
  formatIcsUtcDate,
  safeIcsFilename,
} from "@/lib/calendar-ics";

describe("calendar-ics RFC 5545 builder", () => {
  it("escapes backslashes, commas, semicolons, and newlines cleanly", () => {
    expect(escapeIcsText("A\\B, C; D\r\nLine 2\nLine 3")).toBe(
      "A\\\\B\\, C\\; D\\nLine 2\\nLine 3"
    );
  });

  it("folds lines strictly within 75 UTF-8 octets without splitting multi-byte chars", () => {
    const longAscii = `DESCRIPTION:${"a".repeat(180)}`;
    const folded = foldIcsLine(longAscii);
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(2);
    for (const part of parts) {
      expect(Buffer.byteLength(part, "utf8")).toBeLessThanOrEqual(75);
    }
    expect(parts[1]?.startsWith(" ")).toBe(true);
    // Unfolding should restore the exact original line
    expect(folded.replace(/\r\n /g, "")).toBe(longAscii);

    // Multi-byte UTF-8 emojis (4 bytes each)
    const emojiLine = `SUMMARY:${"🚀".repeat(30)}`;
    const foldedEmoji = foldIcsLine(emojiLine);
    for (const part of foldedEmoji.split("\r\n")) {
      expect(Buffer.byteLength(part, "utf8")).toBeLessThanOrEqual(75);
      expect(part.includes("\uFFFD")).toBe(false);
    }
    expect(foldedEmoji.replace(/\r\n /g, "")).toBe(emojiLine);
  });

  it("builds a complete RFC 5545 VCALENDAR with CRLF endings, 1-hour duration, and 30-min VALARM", () => {
    const start = new Date("2026-06-15T17:30:00.000Z");
    const now = new Date("2026-06-10T12:00:00.000Z");

    const ics = buildInterviewIcs({
      id: "app_123",
      company: "Acme, Inc.",
      role: "Staff Engineer; Platform",
      interviewAt: start,
      interviewRound: "Technical Loop",
      location: "Zoom / Remote",
      url: "https://acme.example/jobs/42",
      notes: "Prep system design\nReview GraphQL\\REST tradeoffs",
      now,
    });

    // Must use CRLF line endings exclusively and end with CRLF
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);

    // Every folded line must be <= 75 UTF-8 octets
    for (const line of ics.slice(0, -2).split("\r\n")) {
      expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
    }

    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain("BEGIN:VCALENDAR\r\n");
    expect(unfolded).toContain("VERSION:2.0\r\n");
    expect(unfolded).toContain("BEGIN:VEVENT\r\n");
    expect(unfolded).toContain("UID:interview-app_123@job-tracker\r\n");
    expect(unfolded).toContain(`DTSTAMP:${formatIcsUtcDate(now)}\r\n`);
    expect(unfolded).toContain("DTSTART:20260615T173000Z\r\n");
    expect(unfolded).toContain("DTEND:20260615T183000Z\r\n");
    expect(unfolded).toContain(
      "SUMMARY:Acme\\, Inc. — Technical Loop (Staff Engineer\\; Platform)\r\n"
    );
    expect(unfolded).toContain("LOCATION:Zoom / Remote\r\n");
    expect(unfolded).toContain("URL:https://acme.example/jobs/42\r\n");
    expect(unfolded).toContain(
      "Review GraphQL\\\\REST tradeoffs"
    );
    expect(unfolded).toContain("BEGIN:VALARM\r\n");
    expect(unfolded).toContain("TRIGGER:-PT30M\r\n");
    expect(unfolded).toContain("ACTION:DISPLAY\r\n");
    expect(unfolded).toContain("END:VALARM\r\n");
    expect(unfolded).toContain("END:VEVENT\r\n");
    expect(unfolded).toContain("END:VCALENDAR\r\n");
  });

  it("omits unsafe non-http(s) URLs and optional blank fields", () => {
    const ics = buildInterviewIcs({
      id: "app_456",
      company: "Stripe",
      role: "Backend Engineer",
      interviewAt: new Date("2026-07-01T15:00:00.000Z"),
      url: "javascript:alert(1)",
      location: "   ",
      notes: null,
      now: new Date("2026-06-20T00:00:00.000Z"),
    });

    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).not.toContain("URL:");
    expect(unfolded).not.toContain("LOCATION:");
    expect(unfolded).toContain("SUMMARY:Stripe Interview — Backend Engineer\r\n");
  });

  it("produces clean, header-safe filenames via safeIcsFilename", () => {
    expect(safeIcsFilename("Stripe, Inc.", "Senior Software Engineer")).toBe(
      "interview-stripe-inc-senior-software-engineer.ics"
    );
    expect(safeIcsFilename("Café & Co.\r\nEvil", "../../secret")).toBe(
      "interview-cafe-co-evil-secret.ics"
    );
    expect(safeIcsFilename("!!!", "")).toBe("interview-interview.ics");
  });
});
