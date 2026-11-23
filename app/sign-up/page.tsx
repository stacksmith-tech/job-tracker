import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignUpForm } from "@/components/auth-forms";
import { AuthShell } from "@/components/auth-shell";
import { sanitizeNextPath } from "@/lib/auth-validation";
import { getCurrentUser } from "@/lib/current-user";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create account — Job Application Tracker",
};

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next: rawNext } = await searchParams;
  const next = sanitizeNextPath(rawNext);
  const user = await getCurrentUser();
  if (user) {
    redirect(next);
  }

  const signInHref =
    next !== "/applications"
      ? `/sign-in?next=${encodeURIComponent(next)}`
      : "/sign-in";

  return (
    <AuthShell
      title="Create your account"
      description="Start tracking roles, notes, and resumes in a few seconds."
      footerPrompt="Already have an account?"
      footerLinkLabel="Sign in"
      footerLinkHref={signInHref}
    >
      <SignUpForm next={next} />
    </AuthShell>
  );
}
