import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/auth-forms";
import { AuthShell } from "@/components/auth-shell";
import { buttonVariants } from "@/components/ui/button";
import { verifyPasswordResetToken } from "@/lib/password-reset";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Choose a new password — Job Application Tracker",
};

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const cleanToken = token?.trim() ?? "";
  const valid = cleanToken ? await verifyPasswordResetToken(cleanToken) : null;

  return (
    <AuthShell
      title="Choose a new password"
      description={
        valid
          ? "Pick a strong password with at least 8 characters, one uppercase letter, one number, and one special character."
          : "This password reset link is invalid or has expired."
      }
      footerPrompt="Back to your account?"
      footerLinkLabel="Sign in"
      footerLinkHref="/sign-in"
    >
      {valid ? (
        <ResetPasswordForm token={cleanToken} />
      ) : (
        <div className="flex flex-col gap-4 text-sm">
          <p className="text-muted-foreground">
            Reset links expire after 1 hour and can only be used once. Request a
            fresh link below.
          </p>
          <Link
            href="/forgot-password"
            className={`${buttonVariants({ size: "lg" })} h-10 w-full`}
          >
            Request a new reset link
          </Link>
        </div>
      )}
    </AuthShell>
  );
}
