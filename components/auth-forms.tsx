"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Check, Circle, Eye, EyeOff, Loader2 } from "lucide-react";
import {
  requestPasswordResetAction,
  resetPasswordAction,
  signInAction,
  signUpAction,
} from "@/app/actions/auth";
import { checkPasswordRules } from "@/lib/auth-validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-xs text-destructive">
      {message}
    </p>
  );
}

function PasswordInput({
  id,
  name,
  autoComplete,
  placeholder,
  invalid,
  describedBy,
  value,
  onChange,
}: {
  id: string;
  name: string;
  autoComplete: string;
  placeholder: string;
  invalid: boolean;
  describedBy?: string;
  value?: string;
  onChange?: (value: string) => void;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Input
        id={id}
        name={name}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        placeholder={placeholder}
        required
        value={value}
        onChange={onChange ? (event) => onChange(event.target.value) : undefined}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        className="h-10 pr-10"
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

function PasswordChecklist({
  id,
  password,
}: {
  id: string;
  password: string;
}) {
  const checks = checkPasswordRules(password);
  return (
    <ul
      id={id}
      className="grid grid-cols-1 gap-1 pt-0.5 text-xs sm:grid-cols-2"
    >
      {checks.map((rule) => (
        <li
          key={rule.id}
          className={`flex items-center gap-1.5 transition-colors ${
            rule.met
              ? "font-medium text-emerald-700 dark:text-emerald-400"
              : "text-muted-foreground"
          }`}
        >
          {rule.met ? (
            <Check aria-hidden="true" className="size-3.5 shrink-0" />
          ) : (
            <Circle aria-hidden="true" className="size-3 shrink-0 opacity-60" />
          )}
          <span>{rule.label}</span>
        </li>
      ))}
    </ul>
  );
}

export function SignInForm({
  next,
  notice,
}: {
  next: string;
  notice?: string;
}) {
  const [state, formAction, pending] = useActionState(signInAction, {});
  const [email, setEmail] = useState("");
  const fieldErrors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next} />

      {notice && !state.error ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-300"
        >
          {notice}
        </p>
      ) : null}

      {state.error && !state.fieldErrors ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {state.error}
        </p>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="signin-email">Email</Label>
        <Input
          id="signin-email"
          name="email"
          type="email"
          autoComplete="email"
          autoFocus
          required
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={Boolean(fieldErrors.email)}
          aria-describedby={fieldErrors.email ? "signin-email-error" : undefined}
          className="h-10"
        />
        <FieldError id="signin-email-error" message={fieldErrors.email} />
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="signin-password">Password</Label>
          <Link
            href="/forgot-password"
            className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            Forgot password?
          </Link>
        </div>
        <PasswordInput
          id="signin-password"
          name="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          invalid={Boolean(fieldErrors.password)}
          describedBy={
            fieldErrors.password ? "signin-password-error" : undefined
          }
        />
        <FieldError id="signin-password-error" message={fieldErrors.password} />
      </div>

      <Button
        type="submit"
        size="lg"
        disabled={pending}
        className="mt-1 h-10 w-full"
      >
        {pending ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            Signing in…
          </>
        ) : (
          "Sign in"
        )}
      </Button>
    </form>
  );
}

export function SignUpForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(signUpAction, {});
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const fieldErrors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next} />

      {state.error && !state.fieldErrors ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {state.error}
        </p>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="signup-name">
          Name <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Input
          id="signup-name"
          name="name"
          type="text"
          autoComplete="name"
          autoFocus
          placeholder="Ada Lovelace"
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={Boolean(fieldErrors.name)}
          aria-describedby={fieldErrors.name ? "signup-name-error" : undefined}
          className="h-10"
        />
        <FieldError id="signup-name-error" message={fieldErrors.name} />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="signup-email">Email</Label>
        <Input
          id="signup-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={Boolean(fieldErrors.email)}
          aria-describedby={fieldErrors.email ? "signup-email-error" : undefined}
          className="h-10"
        />
        <FieldError id="signup-email-error" message={fieldErrors.email} />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="signup-password">Password</Label>
        <PasswordInput
          id="signup-password"
          name="password"
          autoComplete="new-password"
          placeholder="Create a strong password"
          value={password}
          onChange={setPassword}
          invalid={Boolean(fieldErrors.password)}
          describedBy={
            fieldErrors.password
              ? "signup-password-error"
              : "signup-password-rules"
          }
        />
        <PasswordChecklist id="signup-password-rules" password={password} />
        <FieldError id="signup-password-error" message={fieldErrors.password} />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="signup-confirm-password">Confirm password</Label>
        <PasswordInput
          id="signup-confirm-password"
          name="confirmPassword"
          autoComplete="new-password"
          placeholder="Re-enter your password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          invalid={Boolean(fieldErrors.confirmPassword)}
          describedBy={
            fieldErrors.confirmPassword
              ? "signup-confirm-password-error"
              : undefined
          }
        />
        <FieldError
          id="signup-confirm-password-error"
          message={fieldErrors.confirmPassword}
        />
      </div>

      <Button
        type="submit"
        size="lg"
        disabled={pending}
        className="mt-1 h-10 w-full"
      >
        {pending ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            Creating account…
          </>
        ) : (
          "Create account"
        )}
      </Button>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState(
    requestPasswordResetAction,
    {}
  );
  const [email, setEmail] = useState("");
  const fieldErrors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {state.success ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2.5 text-sm text-emerald-800 dark:text-emerald-300"
        >
          {state.success}
        </p>
      ) : null}

      {state.error && !state.fieldErrors ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {state.error}
        </p>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="forgot-email">Email</Label>
        <Input
          id="forgot-email"
          name="email"
          type="email"
          autoComplete="email"
          autoFocus
          required
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={Boolean(fieldErrors.email)}
          aria-describedby={fieldErrors.email ? "forgot-email-error" : undefined}
          className="h-10"
        />
        <FieldError id="forgot-email-error" message={fieldErrors.email} />
      </div>

      <Button
        type="submit"
        size="lg"
        disabled={pending}
        className="mt-1 h-10 w-full"
      >
        {pending ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            Sending reset link…
          </>
        ) : (
          "Send reset link"
        )}
      </Button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState(resetPasswordAction, {});
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const fieldErrors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="token" value={token} />

      {state.error && !state.fieldErrors ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {state.error}
        </p>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="reset-password">New password</Label>
        <PasswordInput
          id="reset-password"
          name="password"
          autoComplete="new-password"
          placeholder="Choose a strong new password"
          value={password}
          onChange={setPassword}
          invalid={Boolean(fieldErrors.password)}
          describedBy={
            fieldErrors.password ? "reset-password-error" : "reset-password-rules"
          }
        />
        <PasswordChecklist id="reset-password-rules" password={password} />
        <FieldError id="reset-password-error" message={fieldErrors.password} />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="reset-confirm-password">Confirm new password</Label>
        <PasswordInput
          id="reset-confirm-password"
          name="confirmPassword"
          autoComplete="new-password"
          placeholder="Re-enter your new password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          invalid={Boolean(fieldErrors.confirmPassword)}
          describedBy={
            fieldErrors.confirmPassword
              ? "reset-confirm-password-error"
              : undefined
          }
        />
        <FieldError
          id="reset-confirm-password-error"
          message={fieldErrors.confirmPassword}
        />
      </div>

      <Button
        type="submit"
        size="lg"
        disabled={pending}
        className="mt-1 h-10 w-full"
      >
        {pending ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            Updating password…
          </>
        ) : (
          "Update password"
        )}
      </Button>
    </form>
  );
}
