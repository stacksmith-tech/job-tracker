export const SESSION_COOKIE_NAME = "jt_session";
export const THEME_COOKIE_NAME = "jt_theme";

export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

export function isPlausibleSessionToken(
  value: string | undefined | null
): value is string {
  return typeof value === "string" && SESSION_TOKEN_PATTERN.test(value);
}
