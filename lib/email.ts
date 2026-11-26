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
    .replace(/"/g, "&quot;");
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
