"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { signInAction, signUpAction } from "@/app/actions/auth";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth-validation";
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
}: {
  id: string;
  name: string;
  autoComplete: string;
  placeholder: string;
  invalid: boolean;
  describedBy?: string;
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

export function SignInForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(signInAction, {});
  const [email, setEmail] = useState("");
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
        <Label htmlFor="signin-password">Password</Label>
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
          placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
          invalid={Boolean(fieldErrors.password)}
          describedBy={
            fieldErrors.password
              ? "signup-password-error"
              : "signup-password-hint"
          }
        />
        {fieldErrors.password ? (
          <FieldError id="signup-password-error" message={fieldErrors.password} />
        ) : (
          <p id="signup-password-hint" className="text-xs text-muted-foreground">
            Use at least {MIN_PASSWORD_LENGTH} characters.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="signup-confirm-password">Confirm password</Label>
        <PasswordInput
          id="signup-confirm-password"
          name="confirmPassword"
          autoComplete="new-password"
          placeholder="Re-enter your password"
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
