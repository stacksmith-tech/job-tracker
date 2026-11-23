import { headers } from "next/headers";

export type SendEmailResult =
  | { ok: true; mode: "resend" | "console" }
  | { ok: false; error: string };

export async function resolveAppOrigin(): Promise<string> {
  const configured =
    process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  try {
    const headerStore = await headers();
    const origin = headerStore.get("origin");
    if (origin && /^https?:\/\//i.test(origin)) {
      return origin.replace(/\/+$/, "");
    }
    const host =
      headerStore.get("x-forwarded-host") || headerStore.get("host");
    if (host) {
      const proto =
        headerStore.get("x-forwarded-proto") ||
        (host.startsWith("localhost") || host.startsWith("127.0.0.1")
          ? "http"
          : "https");
      return `${proto}://${host}`.replace(/\/+$/, "");
    }
  } catch {
    // Called outside request context (e.g. unit tests)
  }

  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProd) {
    return `https://${vercelProd.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }

  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }

  return "http://localhost:3000";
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
