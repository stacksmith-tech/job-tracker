import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ForgotPasswordForm } from "@/components/auth-forms";
import { AuthShell } from "@/components/auth-shell";
import { getCurrentUser } from "@/lib/current-user";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Forgot password — Job Application Tracker",
};

export default async function ForgotPasswordPage() {
  const user = await getCurrentUser();
  if (user) {
    redirect("/applications");
  }

  return (
    <AuthShell
      title="Reset your password"
      description="Enter your account email and we'll send you a 1-hour link to choose a new password."
      footerPrompt="Remembered your password?"
      footerLinkLabel="Back to sign in"
      footerLinkHref="/sign-in"
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
