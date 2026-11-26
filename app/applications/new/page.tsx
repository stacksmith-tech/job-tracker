import Link from "next/link";
import { createApplication } from "@/app/actions/applications";
import { requireUserId } from "@/lib/current-user";
import { ApplicationForm } from "@/components/application-form";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageShell } from "@/components/page-shell";
import { runDb } from "@/lib/db";
import { listUserResumes } from "@/lib/resumes";
import { DatabaseUnavailable } from "@/components/database-unavailable";

export const dynamic = "force-dynamic";

export default async function NewApplicationPage() {
  const userId = await requireUserId();
  const loaded = await runDb(async () => {
    const resumes = await listUserResumes(userId);
    return resumes.map((resume) => ({
      id: resume.id,
      label: resume.label,
      fileName: resume.fileName,
      isDefault: resume.isDefault,
    }));
  });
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
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Add application
        </h1>
        <p className="text-sm text-muted-foreground">
          Company and role are required. Add follow-up notes on the application
          after you save. Press Escape or Cancel to return to the list.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>New application</CardTitle>
          <CardDescription>
            Saved privately to your account.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ApplicationForm
            action={createApplication}
            resumes={resumes}
            enableUrlImport
            submitLabel="Save application"
            footer={
              <Link
                href="/applications"
                className={buttonVariants({ variant: "outline" })}
              >
                Cancel
              </Link>
            }
          />
        </CardContent>
      </Card>
    </PageShell>
  );
}
