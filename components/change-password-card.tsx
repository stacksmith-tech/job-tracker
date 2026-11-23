"use client";

import { useActionState, useState, useTransition } from "react";
import { Check, Circle, Eye, EyeOff, Loader2, Mail } from "lucide-react";
import {
  changePasswordAction,
  sendResetEmailForCurrentUserAction,
} from "@/app/actions/auth";
import { checkPasswordRules } from "@/lib/auth-validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function SecretField({
  id,
  name,
  autoComplete,
  placeholder,
  value,
  onChange,
  invalid,
}: {
  id: string;
  name: string;
  autoComplete: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  invalid: boolean;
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
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={invalid}
        className="h-9 pr-10"
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

export function ChangePasswordCard({ userEmail }: { userEmail: string }) {
  const [state, formAction, pending] = useActionState(changePasswordAction, {});
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [emailStatus, setEmailStatus] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);
  const [sendingEmail, startEmailTransition] = useTransition();

  const fieldErrors = state.fieldErrors ?? {};
  const rules = checkPasswordRules(newPassword);

  function handleSendResetEmail() {
    setEmailStatus(null);
    startEmailTransition(async () => {
      const res = await sendResetEmailForCurrentUserAction();
      if (res.ok) {
        setEmailStatus({ kind: "ok", text: res.message });
      } else {
        setEmailStatus({ kind: "err", text: res.error });
      }
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <form
        action={async (formData) => {
          formAction(formData);
        }}
        className="flex flex-col gap-3.5"
        noValidate
      >
        {state.success ? (
          <p
            role="status"
            className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-300"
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
          <Label htmlFor="cp-current">Current password</Label>
          <SecretField
            id="cp-current"
            name="currentPassword"
            autoComplete="current-password"
            placeholder="Enter current password"
            value={currentPassword}
            onChange={setCurrentPassword}
            invalid={Boolean(fieldErrors.currentPassword)}
          />
          {fieldErrors.currentPassword ? (
            <p role="alert" className="text-xs text-destructive">
              {fieldErrors.currentPassword}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cp-new">New password</Label>
          <SecretField
            id="cp-new"
            name="password"
            autoComplete="new-password"
            placeholder="Create a strong new password"
            value={newPassword}
            onChange={setNewPassword}
            invalid={Boolean(fieldErrors.password)}
          />
          <ul className="grid grid-cols-1 gap-1 pt-0.5 text-xs sm:grid-cols-2">
            {rules.map((rule) => (
              <li
                key={rule.id}
                className={`flex items-center gap-1.5 ${
                  rule.met
                    ? "font-medium text-emerald-700 dark:text-emerald-400"
                    : "text-muted-foreground"
                }`}
              >
                {rule.met ? (
                  <Check className="size-3.5 shrink-0" />
                ) : (
                  <Circle className="size-3 shrink-0 opacity-60" />
                )}
                <span>{rule.label}</span>
              </li>
            ))}
          </ul>
          {fieldErrors.password ? (
            <p role="alert" className="text-xs text-destructive">
              {fieldErrors.password}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cp-confirm">Confirm new password</Label>
          <SecretField
            id="cp-confirm"
            name="confirmPassword"
            autoComplete="new-password"
            placeholder="Re-enter new password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            invalid={Boolean(fieldErrors.confirmPassword)}
          />
          {fieldErrors.confirmPassword ? (
            <p role="alert" className="text-xs text-destructive">
              {fieldErrors.confirmPassword}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Button type="submit" disabled={pending}>
            {pending ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Updating…
              </>
            ) : (
              "Update password"
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={sendingEmail}
            onClick={handleSendResetEmail}
          >
            <Mail className="size-3.5" />
            {sendingEmail ? "Sending…" : "Email me a reset link"}
          </Button>
        </div>
      </form>

      {emailStatus ? (
        <p
          role={emailStatus.kind === "err" ? "alert" : "status"}
          className={
            emailStatus.kind === "ok"
              ? "rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300"
              : "rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          }
        >
          {emailStatus.text}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Forgot your current password? We can send a 1-hour reset link to{" "}
          <span className="font-medium text-foreground">{userEmail}</span>.
        </p>
      )}
    </div>
  );
}
