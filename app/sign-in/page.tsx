import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/auth-forms";
import { AuthShell } from "@/components/auth-shell";
import { sanitizeNextPath } from "@/lib/auth-validation";
import { getCurrentUser } from "@/lib/current-user";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign in — Job Application Tracker",
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reset?: string }>;
}) {
  const { next: rawNext, reset } = await searchParams;
  const next = sanitizeNextPath(rawNext);
  const user = await getCurrentUser();
  if (user) {
    redirect(next);
  }

  const signUpHref =
    next !== "/applications"
      ? `/sign-up?next=${encodeURIComponent(next)}`
      : "/sign-up";

  return (
    <AuthShell
      title="Welcome back"
      description="Sign in with your email and password to view your applications."
      footerPrompt="New to Job Tracker?"
      footerLinkLabel="Create an account"
      footerLinkHref={signUpHref}
    >
      <SignInForm
        next={next}
        notice={
          reset === "1"
            ? "Your password has been updated. Sign in with your new password."
            : undefined
        }
      />
    </AuthShell>
  );
}
