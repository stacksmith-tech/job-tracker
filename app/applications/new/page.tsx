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
import { DatabaseUnavailable } from "@/components/database-unavailable";

export const dynamic = "force-dynamic";

export default async function NewApplicationPage() {
  const userId = await requireUserId();
  const loaded = await runDb((db) =>
    db.resume.findUnique({
      where: { userId },
      select: { id: true, fileName: true },
    })
  );
  if (!loaded.ok) {
    return <DatabaseUnavailable />;
  }
  const currentResume = loaded.data;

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
            Saved to your local Postgres database.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ApplicationForm
            action={createApplication}
            currentResume={currentResume}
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
