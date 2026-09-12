import Link from "next/link";
import { notFound } from "next/navigation";
import { updateApplication } from "@/app/actions/applications";
import { ApplicationForm } from "@/components/application-form";
import { ApplicationNotes } from "@/components/application-notes";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ArchiveApplicationButton } from "@/components/archive-application-button";
import { DeleteApplicationButton } from "@/components/delete-application-button";
import { RestoreApplicationButton } from "@/components/restore-application-button";
import { VisitLink } from "@/components/visit-link";
import { PageShell } from "@/components/page-shell";
import { requireUserId } from "@/lib/current-user";
import { statusLabel } from "@/lib/application-status";
import { postingUrl } from "@/lib/job-url";
import { runDb } from "@/lib/db";
import { DatabaseUnavailable } from "@/components/database-unavailable";
import {
  listApplicationNotes,
  migrateLegacyNotes,
} from "@/lib/application-notes";

export const dynamic = "force-dynamic";

export default async function ApplicationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const userId = await requireUserId();

  const loaded = await runDb(async (db) => {
    const application = await db.application.findFirst({
      where: { id, userId },
    });
    if (!application) {
      return { application: null, currentResume: null, notes: [] };
    }
    await migrateLegacyNotes(userId, application.id);
    const [currentResume, notes] = await Promise.all([
      db.resume.findUnique({
        where: { userId },
        select: { id: true, fileName: true },
      }),
      listApplicationNotes(userId, application.id),
    ]);
    return { application, currentResume, notes: notes ?? [] };
  });
  if (!loaded.ok) {
    return <DatabaseUnavailable />;
  }
  const { application, currentResume, notes } = loaded.data;

  if (!application) {
    notFound();
  }

  const updateAction = updateApplication.bind(null, application.id);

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
          {application.company}
        </h1>
        <p className="text-sm text-muted-foreground">
          {application.role} · {statusLabel(application.status)}
          {application.archivedAt ? " · Archived" : ""}
        </p>
        <div className="mt-3">
          {postingUrl(application.url) ? (
            <VisitLink url={application.url} />
          ) : (
            <p className="text-sm text-muted-foreground">No link</p>
          )}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Notes</CardTitle>
          <CardDescription>
            Newest first. Add dated entries for screens, follow-ups, and
            offers. Old notes from the previous single field are copied here
            once.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ApplicationNotes applicationId={application.id} notes={notes} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Edit application</CardTitle>
          <CardDescription>
            Change any field, including status, then save. Escape or Cancel
            returns to the list.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ApplicationForm
            key={application.id}
            action={updateAction}
            values={application}
            currentResume={currentResume}
            submitLabel="Save changes"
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

      <Card>
        <CardHeader>
          <CardTitle>{application.archivedAt ? "Restore" : "Archive"}</CardTitle>
          <CardDescription>
            {application.archivedAt
              ? "Put this application back on the default list and board."
              : "Hide this application from the default list and board. It is not deleted."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {application.archivedAt ? (
            <RestoreApplicationButton id={application.id} />
          ) : (
            <ArchiveApplicationButton
              id={application.id}
              company={application.company}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Delete</CardTitle>
          <CardDescription>
            Removes this application from the local database. This cannot be
            undone.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DeleteApplicationButton
            id={application.id}
            company={application.company}
          />
        </CardContent>
      </Card>
    </PageShell>
  );
}
