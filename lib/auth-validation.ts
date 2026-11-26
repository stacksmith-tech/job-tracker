export type AuthFieldErrors = {
  name?: string;
  email?: string;
  currentPassword?: string;
  password?: string;
  confirmPassword?: string;
};

export type AuthFormState = {
  error?: string;
  success?: string;
  fieldErrors?: AuthFieldErrors;
  values?: {
    name?: string;
    email?: string;
  };
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

export type PasswordRuleCheck = {
  id: "length" | "uppercase" | "number" | "special";
  label: string;
  met: boolean;
};

export function checkPasswordRules(password: string): PasswordRuleCheck[] {
  return [
    {
      id: "length",
      label: `At least ${MIN_PASSWORD_LENGTH} characters`,
      met: password.length >= MIN_PASSWORD_LENGTH,
    },
    {
      id: "uppercase",
      label: "One uppercase letter (A-Z)",
      met: /[A-Z]/.test(password),
    },
    {
      id: "number",
      label: "One number (0-9)",
      met: /[0-9]/.test(password),
    },
    {
      id: "special",
      label: "One special character (!@#$…)",
      met: /[^A-Za-z0-9]/.test(password),
    },
  ];
}

export function validateNewPassword(password: string): string | undefined {
  if (!password) {
    return "Password is required.";
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`;
  }

  const missing: string[] = [];
  if (password.length < MIN_PASSWORD_LENGTH) {
    missing.push(`at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  if (!/[A-Z]/.test(password)) {
    missing.push("one uppercase letter");
  }
  if (!/[0-9]/.test(password)) {
    missing.push("one number");
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    missing.push("one special character");
  }

  if (missing.length > 0) {
    return `Password must include ${missing.join(", ")}.`;
  }
  return undefined;
}

export function normalizeEmail(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

export function normalizeName(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && EMAIL_PATTERN.test(email);
}

const AUTH_REDIRECT_PREFIXES = [
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/reset-password",
];

export function sanitizeNextPath(raw: unknown): string {
  if (typeof raw !== "string") return "/applications";
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\x00-\x1f\x7f]/.test(trimmed)
  ) {
    return "/applications";
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, "https://app.local");
  } catch {
    return "/applications";
  }

  if (parsed.origin !== "https://app.local") {
    return "/applications";
  }

  const pathname = parsed.pathname;
  if (
    pathname === "/" ||
    AUTH_REDIRECT_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    )
  ) {
    return "/applications";
  }

  return `${pathname}${parsed.search}${parsed.hash}`;
}

export function validateSignInInput(formData: FormData):
  | { ok: true; data: { email: string; password: string; next: string } }
  | { ok: false; state: AuthFormState } {
  const email = normalizeEmail(formData.get("email"));
  const password =
    typeof formData.get("password") === "string"
      ? String(formData.get("password"))
      : "";
  const next = sanitizeNextPath(formData.get("next"));
  const fieldErrors: AuthFieldErrors = {};

  if (!email) {
    fieldErrors.email = "Email is required.";
  } else if (!isValidEmail(email)) {
    fieldErrors.email = "Enter a valid email address.";
  }

  if (!password) {
    fieldErrors.password = "Password is required.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      state: {
        error: "Please fix the highlighted fields.",
        fieldErrors,
        values: { email },
      },
    };
  }

  return { ok: true, data: { email, password, next } };
}

export function validateSignUpInput(formData: FormData):
  | {
      ok: true;
      data: { name: string | null; email: string; password: string; next: string };
    }
  | { ok: false; state: AuthFormState } {
  const name = normalizeName(formData.get("name"));
  const email = normalizeEmail(formData.get("email"));
  const password =
    typeof formData.get("password") === "string"
      ? String(formData.get("password"))
      : "";
  const confirmPassword =
    typeof formData.get("confirmPassword") === "string"
      ? String(formData.get("confirmPassword"))
      : "";
  const next = sanitizeNextPath(formData.get("next"));
  const fieldErrors: AuthFieldErrors = {};

  if (name.length > 100) {
    fieldErrors.name = "Name must be 100 characters or fewer.";
  }

  if (!email) {
    fieldErrors.email = "Email is required.";
  } else if (!isValidEmail(email)) {
    fieldErrors.email = "Enter a valid email address.";
  }

  const passwordError = validateNewPassword(password);
  if (passwordError) {
    fieldErrors.password = passwordError;
  }

  if (!confirmPassword) {
    fieldErrors.confirmPassword = "Confirm your password.";
  } else if (password && confirmPassword !== password) {
    fieldErrors.confirmPassword = "Passwords do not match.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      state: {
        error: "Please fix the highlighted fields.",
        fieldErrors,
        values: { name, email },
      },
    };
  }

  return {
    ok: true,
    data: {
      name: name || null,
      email,
      password,
      next,
    },
  };
}

export function validateResetPasswordInput(formData: FormData):
  | { ok: true; data: { token: string; password: string } }
  | { ok: false; state: AuthFormState } {
  const token =
    typeof formData.get("token") === "string"
      ? String(formData.get("token")).trim()
      : "";
  const password =
    typeof formData.get("password") === "string"
      ? String(formData.get("password"))
      : "";
  const confirmPassword =
    typeof formData.get("confirmPassword") === "string"
      ? String(formData.get("confirmPassword"))
      : "";
  const fieldErrors: AuthFieldErrors = {};

  if (!token) {
    return {
      ok: false,
      state: { error: "Missing password reset token. Request a new link." },
    };
  }

  const passwordError = validateNewPassword(password);
  if (passwordError) {
    fieldErrors.password = passwordError;
  }

  if (!confirmPassword) {
    fieldErrors.confirmPassword = "Confirm your new password.";
  } else if (password && confirmPassword !== password) {
    fieldErrors.confirmPassword = "Passwords do not match.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      state: {
        error: "Please fix the highlighted fields.",
        fieldErrors,
      },
    };
  }

  return { ok: true, data: { token, password } };
}
