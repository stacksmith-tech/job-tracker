import Link from "next/link";
import {
  ResumeUploadForm,
  ResumeVersionRow,
} from "@/components/resume-forms";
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
import { listUserResumes, MAX_RESUMES_PER_USER } from "@/lib/resumes";
import { DatabaseUnavailable } from "@/components/database-unavailable";
import { formatBytes, resumeKindLabel } from "@/lib/resume-storage";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

export default async function ResumeSettingsPage() {
  const userId = await requireUserId();
  const loaded = await runDb(() => listUserResumes(userId));
  if (!loaded.ok) {
    return <DatabaseUnavailable />;
  }
  const resumes = loaded.data;

  return (
    <PageShell width="narrow">
      <div>
        <Link
          href="/applications"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Back to applications
        </Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Resumes</h1>
          <Badge variant="outline">
            {resumes.length} / {MAX_RESUMES_PER_USER} versions
          </Badge>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Store up to {MAX_RESUMES_PER_USER} labeled PDF or Word (.docx)
          versions (for example: Frontend, Backend, General). .doc is not
          supported.{" "}
          <Link
            href="/settings/profile"
            className="underline-offset-4 hover:underline"
          >
            Parse default into profile
          </Link>
          .
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Saved resume versions</CardTitle>
          <CardDescription>
            {resumes.length > 0
              ? "Your default resume is used for profile parsing and as the default autofill attachment in the Chrome extension."
              : "Upload a PDF or Word (.docx) file below to attach it to applications and autofill forms."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {resumes.length > 0 ? (
            resumes.map((resume) => (
              <ResumeVersionRow
                key={resume.id}
                hasOtherResumes={resumes.length > 1}
                resume={{
                  id: resume.id,
                  label: resume.label,
                  isDefault: resume.isDefault,
                  fileName: resume.fileName,
                  kindLabel: resumeKindLabel(resume.mimeType),
                  formattedSize: formatBytes(resume.sizeBytes),
                  uploadedDateLabel: resume.createdAt.toLocaleDateString(),
                }}
              />
            ))
          ) : (
            <p className="text-sm text-muted-foreground">
              No resumes uploaded yet.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Upload new resume version</CardTitle>
          <CardDescription>
            Add a tailored version with a short label, or make it your new
            default.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ResumeUploadForm
            currentCount={resumes.length}
            maxCount={MAX_RESUMES_PER_USER}
          />
        </CardContent>
      </Card>
    </PageShell>
  );
}
