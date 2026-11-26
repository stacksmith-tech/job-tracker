import Link from "next/link";
import { ResumeDeleteForm, ResumeUploadForm } from "@/components/resume-forms";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageShell } from "@/components/page-shell";
import { requireUserId } from "@/lib/current-user";
import { runDb } from "@/lib/db";
import { getDefaultResume } from "@/lib/resumes";
import { DatabaseUnavailable } from "@/components/database-unavailable";
import { formatBytes, resumeKindLabel } from "@/lib/resume-storage";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

export default async function ResumeSettingsPage() {
  const userId = await requireUserId();
  const loaded = await runDb(() => getDefaultResume(userId));
  if (!loaded.ok) {
    return <DatabaseUnavailable />;
  }
  const resume = loaded.data;

  return (
    <PageShell width="narrow">
      <div>
        <Link
          href="/applications"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Back to applications
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Resume</h1>
        <p className="text-sm text-muted-foreground">
          One resume per account (PDF or Word). .doc is not supported.{" "}
          <Link
            href="/settings/profile"
            className="underline-offset-4 hover:underline"
          >
            Parse into profile
          </Link>
          .
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Current file</CardTitle>
          <CardDescription>
            {resume
              ? "Download or replace this file. Applications can optionally attach it."
              : "Upload a PDF or Word (.docx) file to attach it when you create or edit an application."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {resume ? (
            <div className="rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-medium">{resume.fileName}</p>
                <Badge variant="outline">{resumeKindLabel(resume.mimeType)}</Badge>
              </div>
              <p className="text-muted-foreground">
                {formatBytes(resume.sizeBytes)} · uploaded{" "}
                {resume.createdAt.toLocaleDateString()}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a
                  href={`/api/resumes/${resume.id}`}
                  className={buttonVariants({ variant: "outline" })}
                >
                  Download
                </a>
                <ResumeDeleteForm />
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No resume uploaded.</p>
          )}

          <ResumeUploadForm hasResume={Boolean(resume)} />
        </CardContent>
      </Card>
    </PageShell>
  );
}
