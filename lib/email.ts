import { headers } from "next/headers";

export type SendEmailResult =
  | { ok: true; mode: "resend" | "console" }
  | { ok: false; error: string };

const SAFE_HOST_PATTERN =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*|\[[0-9a-f:]+\])(?::\d{1,5})?$/i;

function normalizeHttpOrigin(raw: string | undefined | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function normalizeHostToken(raw: string | undefined | null): string | null {
  const first = raw?.split(",")[0]?.trim();
  if (!first || first.length > 255 || !SAFE_HOST_PATTERN.test(first)) {
    return null;
  }
  return first;
}

export function isPasswordResetEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim()) || process.env.NODE_ENV !== "production";
}

export function resolveAppOriginFrom(input: {
  env?: Record<string, string | undefined>;
  headers?: { get(name: string): string | null } | null;
}): string {
  const env = input.env ?? process.env;

  // Prefer trusted environment configuration over attacker-controllable request headers.
  const configuredOrigin =
    normalizeHttpOrigin(env.APP_URL) ??
    normalizeHttpOrigin(env.NEXT_PUBLIC_APP_URL);
  if (configuredOrigin) {
    return configuredOrigin;
  }

  const vercelHost =
    normalizeHostToken(
      env.VERCEL_PROJECT_PRODUCTION_URL?.replace(/^https?:\/\//i, "").replace(/\/.*$/, "")
    ) ??
    normalizeHostToken(
      env.VERCEL_URL?.replace(/^https?:\/\//i, "").replace(/\/.*$/, "")
    );
  if (vercelHost) {
    return `https://${vercelHost}`;
  }

  if (input.headers) {
    const host =
      normalizeHostToken(input.headers.get("host")) ??
      normalizeHostToken(input.headers.get("x-forwarded-host"));
    if (host) {
      const originCandidate = normalizeHttpOrigin(input.headers.get("origin"));
      if (originCandidate) {
        try {
          if (new URL(originCandidate).host.toLowerCase() === host.toLowerCase()) {
            return originCandidate;
          }
        } catch {
          // Fall through to validated host below.
        }
      }

      const rawProto = input.headers
        .get("x-forwarded-proto")
        ?.split(",")[0]
        ?.trim()
        .toLowerCase();
      const proto =
        rawProto === "http" || rawProto === "https"
          ? rawProto
          : host.startsWith("localhost") || host.startsWith("127.0.0.1")
            ? "http"
            : "https";
      const constructed = normalizeHttpOrigin(`${proto}://${host}`);
      if (constructed) {
        return constructed;
      }
    }
  }

  return "http://localhost:3000";
}

export async function resolveAppOrigin(): Promise<string> {
  let headerStore: { get(name: string): string | null } | null = null;
  try {
    headerStore = await headers();
  } catch {
    // Called outside request context (e.g. unit tests)
  }

  return resolveAppOriginFrom({ env: process.env, headers: headerStore });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export type DigestInterviewItem = {
  id?: string;
  company: string;
  role: string;
  interviewAt: Date;
  interviewRound?: string | null;
  location?: string | null;
};

export type DigestActionItem = {
  id?: string;
  company: string;
  role: string;
  status: string;
  reason: string;
};

export type WeeklyRadarDigestSummary = {
  upcomingInterviews: DigestInterviewItem[];
  overdue: DigestActionItem[];
  dueToday: DigestActionItem[];
  stale: DigestActionItem[];
  actionableCount: number;
  activeTotal: number;
};

export type SendWeeklyRadarDigestOptions = {
  to: string;
  name?: string | null;
  appUrl: string;
  summary: WeeklyRadarDigestSummary;
  idempotencyKey?: string;
};

export function formatIsoWeek(date: Date): string {
  const target = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const isoYear = target.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(
    ((target.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7
  );
  return `${isoYear}-W${String(weekNo).padStart(2, "0")}`;
}

export function weeklyRadarIdempotencyKey(
  userKey: string,
  now: Date = new Date()
): string {
  const safeUser =
    userKey
      .trim()
      .replace(/[^a-zA-Z0-9._:@-]/g, "_")
      .slice(0, 180) || "user";
  return `weekly-radar/${safeUser}/${formatIsoWeek(now)}`;
}

const MAX_DIGEST_ITEMS_PER_SECTION = 10;

function formatDigestInterviewDate(date: Date): string {
  return date.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  });
}

function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function renderWeeklyRadarDigestEmail(
  options: SendWeeklyRadarDigestOptions
): { subject: string; text: string; html: string } {
  const baseUrl = options.appUrl.replace(/\/+$/, "");
  const radarUrl = `${baseUrl}/applications/radar`;
  const settingsUrl = `${baseUrl}/settings/profile`;
  const { summary } = options;

  const greeting = options.name?.trim() ? `Hi ${options.name.trim()},` : "Hi,";
  const followUpsDue = [...summary.overdue, ...summary.dueToday];

  const subjectParts: string[] = [];
  if (summary.upcomingInterviews.length > 0) {
    subjectParts.push(
      pluralize(summary.upcomingInterviews.length, "upcoming interview")
    );
  }
  const followUpTotal = followUpsDue.length + summary.stale.length;
  if (followUpTotal > 0) {
    subjectParts.push(pluralize(followUpTotal, "follow-up"));
  }
  const subject =
    subjectParts.length > 0
      ? `Weekly Job Radar: ${subjectParts.join(" & ")}`
      : `Weekly Job Radar: ${pluralize(summary.actionableCount, "item")} need attention`;

  const textLines: string[] = [
    greeting,
    "",
    `Here is your Monday Job Tracker Radar summary (${pluralize(summary.actionableCount, "actionable item")} across ${pluralize(summary.activeTotal, "active application")}):`,
    "",
  ];

  if (summary.upcomingInterviews.length > 0) {
    textLines.push(`UPCOMING INTERVIEWS (${summary.upcomingInterviews.length})`);
    for (const item of summary.upcomingInterviews.slice(0, MAX_DIGEST_ITEMS_PER_SECTION)) {
      const round = item.interviewRound?.trim() ? ` [${item.interviewRound.trim()}]` : "";
      const loc = item.location?.trim() ? ` (${item.location.trim()})` : "";
      textLines.push(
        `- ${item.company} — ${item.role}${round} · ${formatDigestInterviewDate(item.interviewAt)}${loc}`
      );
    }
    if (summary.upcomingInterviews.length > MAX_DIGEST_ITEMS_PER_SECTION) {
      textLines.push(
        `  + ${summary.upcomingInterviews.length - MAX_DIGEST_ITEMS_PER_SECTION} more on your Radar`
      );
    }
    textLines.push("");
  }

  if (followUpsDue.length > 0) {
    textLines.push(`FOLLOW-UPS DUE (${followUpsDue.length})`);
    for (const item of followUpsDue.slice(0, MAX_DIGEST_ITEMS_PER_SECTION)) {
      textLines.push(`- ${item.company} — ${item.role} (${item.reason})`);
    }
    if (followUpsDue.length > MAX_DIGEST_ITEMS_PER_SECTION) {
      textLines.push(
        `  + ${followUpsDue.length - MAX_DIGEST_ITEMS_PER_SECTION} more on your Radar`
      );
    }
    textLines.push("");
  }

  if (summary.stale.length > 0) {
    textLines.push(`STALE APPLICATIONS (${summary.stale.length})`);
    for (const item of summary.stale.slice(0, MAX_DIGEST_ITEMS_PER_SECTION)) {
      textLines.push(`- ${item.company} — ${item.role} (${item.reason})`);
    }
    if (summary.stale.length > MAX_DIGEST_ITEMS_PER_SECTION) {
      textLines.push(
        `  + ${summary.stale.length - MAX_DIGEST_ITEMS_PER_SECTION} more on your Radar`
      );
    }
    textLines.push("");
  }

  textLines.push(
    `Open your Follow-Up Radar: ${radarUrl}`,
    "",
    `Manage weekly digest preferences: ${settingsUrl}`
  );

  const htmlSections: string[] = [];

  if (summary.upcomingInterviews.length > 0) {
    const itemsHtml = summary.upcomingInterviews
      .slice(0, MAX_DIGEST_ITEMS_PER_SECTION)
      .map((item) => {
        const roundBadge = item.interviewRound?.trim()
          ? `<span style="display:inline-block;margin-left:6px;padding:1px 6px;font-size:11px;font-weight:600;border-radius:9999px;background:#e0f2fe;color:#075985;">${escapeHtml(item.interviewRound.trim())}</span>`
          : "";
        const locPart = item.location?.trim()
          ? ` · ${escapeHtml(item.location.trim())}`
          : "";
        return `
          <li style="margin:0 0 10px;padding:10px 12px;border:1px solid #bae6fd;border-radius:8px;background:#f0f9ff;">
            <div style="font-size:14px;font-weight:600;color:#0c4a6e;">
              ${escapeHtml(item.company)}${roundBadge}
            </div>
            <div style="font-size:13px;color:#3f3f46;margin-top:2px;">${escapeHtml(item.role)}</div>
            <div style="font-size:12px;color:#0369a1;margin-top:4px;">${escapeHtml(formatDigestInterviewDate(item.interviewAt))}${locPart}</div>
          </li>`;
      })
      .join("");
    const overflow =
      summary.upcomingInterviews.length > MAX_DIGEST_ITEMS_PER_SECTION
        ? `<p style="margin:4px 0 0;font-size:12px;color:#71717a;">+ ${summary.upcomingInterviews.length - MAX_DIGEST_ITEMS_PER_SECTION} more on your Radar</p>`
        : "";
    htmlSections.push(`
      <div style="margin:0 0 20px;">
        <h3 style="margin:0 0 10px;font-size:14px;text-transform:uppercase;letter-spacing:0.04em;color:#0369a1;">
          Upcoming Interviews (${summary.upcomingInterviews.length})
        </h3>
        <ul style="list-style:none;padding:0;margin:0;">${itemsHtml}</ul>
        ${overflow}
      </div>`);
  }

  if (followUpsDue.length > 0) {
    const itemsHtml = followUpsDue
      .slice(0, MAX_DIGEST_ITEMS_PER_SECTION)
      .map(
        (item) => `
          <li style="margin:0 0 8px;padding:10px 12px;border:1px solid #fde68a;border-radius:8px;background:#fffbeb;">
            <div style="font-size:14px;font-weight:600;color:#18181b;">${escapeHtml(item.company)}</div>
            <div style="font-size:13px;color:#3f3f46;margin-top:2px;">${escapeHtml(item.role)}</div>
            <div style="font-size:12px;color:#92400e;margin-top:4px;">${escapeHtml(item.reason)}</div>
          </li>`
      )
      .join("");
    const overflow =
      followUpsDue.length > MAX_DIGEST_ITEMS_PER_SECTION
        ? `<p style="margin:4px 0 0;font-size:12px;color:#71717a;">+ ${followUpsDue.length - MAX_DIGEST_ITEMS_PER_SECTION} more on your Radar</p>`
        : "";
    htmlSections.push(`
      <div style="margin:0 0 20px;">
        <h3 style="margin:0 0 10px;font-size:14px;text-transform:uppercase;letter-spacing:0.04em;color:#b45309;">
          Follow-Ups Due (${followUpsDue.length})
        </h3>
        <ul style="list-style:none;padding:0;margin:0;">${itemsHtml}</ul>
        ${overflow}
      </div>`);
  }

  if (summary.stale.length > 0) {
    const itemsHtml = summary.stale
      .slice(0, MAX_DIGEST_ITEMS_PER_SECTION)
      .map(
        (item) => `
          <li style="margin:0 0 8px;padding:10px 12px;border:1px solid #e4e4e7;border-radius:8px;background:#fafafa;">
            <div style="font-size:14px;font-weight:600;color:#18181b;">${escapeHtml(item.company)}</div>
            <div style="font-size:13px;color:#3f3f46;margin-top:2px;">${escapeHtml(item.role)}</div>
            <div style="font-size:12px;color:#52525b;margin-top:4px;">${escapeHtml(item.reason)}</div>
          </li>`
      )
      .join("");
    const overflow =
      summary.stale.length > MAX_DIGEST_ITEMS_PER_SECTION
        ? `<p style="margin:4px 0 0;font-size:12px;color:#71717a;">+ ${summary.stale.length - MAX_DIGEST_ITEMS_PER_SECTION} more on your Radar</p>`
        : "";
    htmlSections.push(`
      <div style="margin:0 0 20px;">
        <h3 style="margin:0 0 10px;font-size:14px;text-transform:uppercase;letter-spacing:0.04em;color:#52525b;">
          Stale Applications (${summary.stale.length})
        </h3>
        <ul style="list-style:none;padding:0;margin:0;">${itemsHtml}</ul>
        ${overflow}
      </div>`);
  }

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#18181b;">
      <h2 style="margin:0 0 8px;font-size:20px;">Your Weekly Job Radar</h2>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#3f3f46;">
        ${escapeHtml(greeting)} You have <strong>${escapeHtml(pluralize(summary.actionableCount, "actionable item"))}</strong> across ${escapeHtml(pluralize(summary.activeTotal, "active application"))} this week.
      </p>
      ${htmlSections.join("")}
      <p style="margin:24px 0;">
        <a href="${escapeHtml(radarUrl)}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:10px 18px;border-radius:8px;">
          Open Follow-Up Radar
        </a>
      </p>
      <p style="margin:0 0 8px;font-size:12px;color:#71717a;">
        Direct link: <span style="word-break:break-all;color:#52525b;">${escapeHtml(radarUrl)}</span>
      </p>
      <p style="margin:16px 0 0;padding-top:12px;border-top:1px solid #e4e4e7;font-size:12px;color:#71717a;">
        You opted in to Monday Radar digests. Update preferences anytime in <a href="${escapeHtml(settingsUrl)}" style="color:#52525b;">Profile Settings</a>.
      </p>
    </div>
  `;

  return {
    subject,
    text: textLines.join("\n"),
    html,
  };
}

export async function sendWeeklyRadarDigestEmail(
  options: SendWeeklyRadarDigestOptions
): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from =
    process.env.EMAIL_FROM?.trim() || "Job Tracker <onboarding@resend.dev>";

  const { subject, text, html } = renderWeeklyRadarDigestEmail(options);

  if (!apiKey) {
    if (process.env.NODE_ENV === "production") {
      console.error(
        "[email] RESEND_API_KEY is not configured; cannot send weekly radar digest email."
      );
      return {
        ok: false,
        error: "Weekly digest email service is not configured.",
      };
    }

    console.info(
      `[dev-email] Weekly Radar digest for ${options.to} | "${subject}" (interviews=${options.summary.upcomingInterviews.length}, overdue=${options.summary.overdue.length}, dueToday=${options.summary.dueToday.length}, stale=${options.summary.stale.length})`
    );
    return { ok: true, mode: "console" };
  }

  const idempotencyKey =
    options.idempotencyKey?.trim() ||
    weeklyRadarIdempotencyKey(options.to.trim().toLowerCase());

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        from,
        to: [options.to],
        subject,
        text,
        html,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error("[email] Resend digest API error", response.status, detail);
      return {
        ok: false,
        error: "Could not send weekly digest email.",
      };
    }

    return { ok: true, mode: "resend" };
  } catch (error) {
    console.error("[email] Failed to reach Resend API for digest", error);
    return {
      ok: false,
      error: "Could not send weekly digest email.",
    };
  }
}

export async function sendPasswordResetEmail(options: {
  to: string;
  name?: string | null;
  resetUrl: string;
}): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from =
    process.env.EMAIL_FROM?.trim() || "Job Tracker <onboarding@resend.dev>";

  const greeting = options.name?.trim() ? `Hi ${options.name.trim()},` : "Hi,";
  const text = [
    greeting,
    "",
    "We received a request to reset your Job Tracker password.",
    "",
    `Reset your password (expires in 1 hour):`,
    options.resetUrl,
    "",
    "If you didn't request this, you can safely ignore this email.",
  ].join("\n");

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#18181b;">
      <h2 style="margin:0 0 12px;font-size:20px;">Reset your Job Tracker password</h2>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#3f3f46;">
        ${escapeHtml(greeting)} We received a request to reset your password. Click the button below to choose a new one. This link expires in 1 hour.
      </p>
      <p style="margin:24px 0;">
        <a href="${escapeHtml(options.resetUrl)}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:10px 18px;border-radius:8px;">
          Reset password
        </a>
      </p>
      <p style="margin:0 0 8px;font-size:12px;color:#71717a;">
        Or copy and paste this URL into your browser:
      </p>
      <p style="margin:0 0 20px;font-size:12px;word-break:break-all;color:#52525b;">
        ${escapeHtml(options.resetUrl)}
      </p>
      <p style="margin:0;font-size:12px;color:#71717a;">
        If you didn't request a password reset, you can safely ignore this email.
      </p>
    </div>
  `;

  if (!apiKey) {
    if (process.env.NODE_ENV === "production") {
      console.error(
        "[email] RESEND_API_KEY is not configured; cannot send password reset email."
      );
      return {
        ok: false,
        error: "Password reset email service is not configured yet.",
      };
    }

    console.info(
      `\n[dev-email] Password reset link for ${options.to}:\n${options.resetUrl}\n`
    );
    return { ok: true, mode: "console" };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [options.to],
        subject: "Reset your Job Tracker password",
        text,
        html,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error("[email] Resend API error", response.status, detail);
      return {
        ok: false,
        error: "Could not send reset email right now. Please try again shortly.",
      };
    }

    return { ok: true, mode: "resend" };
  } catch (error) {
    console.error("[email] Failed to reach Resend API", error);
    return {
      ok: false,
      error: "Could not send reset email right now. Please try again shortly.",
    };
  }
}
