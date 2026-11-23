export type AuthFieldErrors = {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
};

export type AuthFormState = {
  error?: string;
  fieldErrors?: AuthFieldErrors;
  values?: {
    name?: string;
    email?: string;
  };
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

export function normalizeEmail(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

export function normalizeName(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && EMAIL_PATTERN.test(email);
}

export function sanitizeNextPath(raw: unknown): string {
  if (typeof raw !== "string") return "/applications";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return "/applications";
  }
  if (
    trimmed === "/" ||
    trimmed === "/sign-in" ||
    trimmed.startsWith("/sign-in?") ||
    trimmed === "/sign-up" ||
    trimmed.startsWith("/sign-up?")
  ) {
    return "/applications";
  }
  return trimmed;
}

export function validateSignInInput(formData: FormData):
  | { ok: true; data: { email: string; password: string; next: string } }
  | { ok: false; state: AuthFormState } {
  const email = normalizeEmail(formData.get("email"));
  const password = typeof formData.get("password") === "string" ? String(formData.get("password")) : "";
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
  const password = typeof formData.get("password") === "string" ? String(formData.get("password")) : "";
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

  if (!password) {
    fieldErrors.password = "Password is required.";
  } else if (password.length < MIN_PASSWORD_LENGTH) {
    fieldErrors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  } else if (password.length > MAX_PASSWORD_LENGTH) {
    fieldErrors.password = `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`;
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
