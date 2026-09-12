/**
 * Local resume heuristics — no LLM, no network.
 *
 * Email: first obvious address
 * Phone: first 10–15 digit phone-like token
 * LinkedIn / GitHub: first matching URL (protocol optional)
 * Name: line above the email, else first line that looks like a person name
 * Headline: short line immediately after the name
 * Location: first "City, ST" (two-letter region)
 * Skills: lines after a Skills / Technical Skills heading, split on
 *   commas / pipes / bullets, until the next section heading
 * Summary: block after Summary / Profile / About, capped at 500 chars
 */

export type ParsedProfile = {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  linkedinUrl: string | null;
  githubUrl: string | null;
  headline: string | null;
  summary: string | null;
  skills: string[];
};

export const SUMMARY_MAX_CHARS = 500;

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE =
  /(?:\+\d{1,3}[\s.-]*)?(?:\(?\d{3}\)?[\s.-]*)\d{3}[\s.-]*\d{4}\b/;
const LINKEDIN_RE =
  /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/(?:in|pub)\/[A-Za-z0-9._%/-]+/i;
const GITHUB_RE =
  /(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)/i;
const LOCATION_RE =
  /\b([A-Z][A-Za-z .'-]+,\s*[A-Z]{2}(?:\s+\d{5}(?:-\d{4})?)?)\b/;

const SECTION_HEADINGS = [
  "summary",
  "profile",
  "professional summary",
  "professional profile",
  "about",
  "about me",
  "objective",
  "skills",
  "technical skills",
  "core skills",
  "technical proficiencies",
  "technologies",
  "experience",
  "work experience",
  "professional experience",
  "employment",
  "education",
  "projects",
  "certifications",
  "awards",
  "languages",
  "publications",
  "volunteer",
  "interests",
  "references",
  "contact",
];

const TITLEISH =
  /^(senior|staff|principal|lead|junior|software|full[ -]?stack|front[ -]?end|back[ -]?end|engineer|developer|manager|designer|analyst|consultant|director|architect)\b/i;

function linesOf(text: string) {
  return text
    .split(/\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function headingKey(line: string) {
  return line.replace(/[:\-–—]+$/, "").trim().toLowerCase();
}

function isHeading(line: string) {
  return SECTION_HEADINGS.includes(headingKey(line));
}

function looksLikeUrl(line: string) {
  return /https?:\/\//i.test(line) || /^(www\.)?\w+\.\w+/.test(line);
}

function looksLikePhone(line: string) {
  const digits = line.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15 && PHONE_RE.test(line);
}

function looksLikeName(line: string) {
  if (EMAIL_RE.test(line) || looksLikeUrl(line) || looksLikePhone(line)) {
    return false;
  }
  if (isHeading(line)) return false;
  if (TITLEISH.test(line)) return false;
  const words = line.split(/\s+/);
  if (words.length < 2 || words.length > 5) return false;
  if (line.length > 60) return false;
  return words.every(
    (word) =>
      /^[A-Za-z][A-Za-z.'-]*$/.test(word) ||
      /^(jr|sr|ii|iii|iv)\.?$/i.test(word)
  );
}

function firstMatch(text: string, regex: RegExp) {
  const match = text.match(regex);
  return match ? match[0] : null;
}

function normalizeUrl(raw: string) {
  const trimmed = raw.replace(/[.,;)\]]+$/, "");
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed.replace(/^\/\//, "")}`;
}

function firstPhone(text: string) {
  const matches = text.match(new RegExp(PHONE_RE, "g")) ?? [];
  for (const value of matches) {
    const digits = value.replace(/\D/g, "");
    if (digits.length >= 10 && digits.length <= 15) return value.trim();
  }
  return null;
}

function githubUrl(text: string) {
  const match = text.match(GITHUB_RE);
  if (!match) return null;
  const user = match[1];
  if (
    /^(features|topics|settings|about|login|orgs|marketplace|pricing|enterprise|notifications|pulls|issues|explore)$/i.test(
      user
    )
  ) {
    return null;
  }
  return normalizeUrl(match[0]);
}

function sectionAfter(lines: string[], headings: string[]) {
  const wanted = new Set(headings.map((h) => h.toLowerCase()));
  const start = lines.findIndex((line) => wanted.has(headingKey(line)));
  if (start < 0) return [];
  const body: string[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (isHeading(lines[i])) break;
    body.push(lines[i]);
  }
  // "Skills: React, Node" on the heading line itself
  const headingLine = lines[start];
  const colon = headingLine.indexOf(":");
  if (colon >= 0) {
    const rest = headingLine.slice(colon + 1).trim();
    if (rest) body.unshift(rest);
  }
  return body;
}

function parseSkills(lines: string[]) {
  const body = sectionAfter(lines, [
    "skills",
    "technical skills",
    "core skills",
    "technical proficiencies",
    "technologies",
  ]);
  const tokens = body
    .flatMap((line) => line.split(/[,|;•·●]/))
    .map((token) => token.replace(/^[-–—*]\s*/, "").trim())
    .filter((token) => token.length >= 2 && token.length <= 40)
    .filter((token) => !isHeading(token) && !EMAIL_RE.test(token));

  const seen = new Set<string>();
  const skills: string[] = [];
  for (const token of tokens) {
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    skills.push(token);
    if (skills.length >= 30) break;
  }
  return skills;
}

function parseSummary(lines: string[]) {
  const body = sectionAfter(lines, [
    "summary",
    "profile",
    "professional summary",
    "professional profile",
    "about",
    "about me",
    "objective",
  ]);
  const text = body.join(" ").replace(/\s+/g, " ").trim();
  if (!text) return null;
  return text.length > SUMMARY_MAX_CHARS
    ? `${text.slice(0, SUMMARY_MAX_CHARS).trim()}…`
    : text;
}

function parseName(lines: string[], email: string | null) {
  if (email) {
    const emailLine = lines.findIndex((line) => line.includes(email));
    if (emailLine > 0) {
      for (let i = emailLine - 1; i >= 0 && i >= emailLine - 3; i--) {
        if (looksLikeName(lines[i])) return lines[i];
      }
    }
  }
  return lines.find((line) => looksLikeName(line)) ?? null;
}

function parseHeadline(lines: string[], name: string | null) {
  if (!name) return null;
  const idx = lines.indexOf(name);
  if (idx < 0 || idx + 1 >= lines.length) return null;
  const next = lines[idx + 1];
  if (isHeading(next) || EMAIL_RE.test(next) || looksLikeUrl(next)) return null;
  if (looksLikePhone(next) || LOCATION_RE.test(next)) return null;
  if (next.length < 4 || next.length > 80) return null;
  return next;
}

export function parseResumeText(text: string): ParsedProfile {
  const lines = linesOf(text);
  const email = firstMatch(text, EMAIL_RE);
  const linkedin = firstMatch(text, LINKEDIN_RE);
  const fullName = parseName(lines, email);

  return {
    fullName,
    email,
    phone: firstPhone(text),
    location: firstMatch(text, LOCATION_RE),
    linkedinUrl: linkedin ? normalizeUrl(linkedin) : null,
    githubUrl: githubUrl(text),
    headline: parseHeadline(lines, fullName),
    summary: parseSummary(lines),
    skills: parseSkills(lines),
  };
}

export function emptyParsedProfile(): ParsedProfile {
  return {
    fullName: null,
    email: null,
    phone: null,
    location: null,
    linkedinUrl: null,
    githubUrl: null,
    headline: null,
    summary: null,
    skills: [],
  };
}
