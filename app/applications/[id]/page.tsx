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
import { RadarCard } from "@/components/radar-card";
import { requireUserId } from "@/lib/current-user";
import { statusLabel, toDateInputValue } from "@/lib/application-status";
import { postingUrl } from "@/lib/job-url";
import { runDb } from "@/lib/db";
import { getDefaultResume } from "@/lib/resumes";
import {
  buildFollowUpDraft,
  evaluateApplicationRadar,
} from "@/lib/pipeline-radar";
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
      return {
        application: null,
        currentResume: null,
        notes: [],
        profile: null,
      };
    }
    await migrateLegacyNotes(userId, application.id);
    const [currentResume, notes, profile] = await Promise.all([
      getDefaultResume(userId).then((resume) =>
        resume ? { id: resume.id, fileName: resume.fileName } : null
      ),
      listApplicationNotes(userId, application.id),
      db.profile.findUnique({
        where: { userId },
        select: {
          fullName: true,
          email: true,
          phone: true,
          linkedinUrl: true,
          githubUrl: true,
        },
      }),
    ]);
    return { application, currentResume, notes: notes ?? [], profile };
  });
  if (!loaded.ok) {
    return <DatabaseUnavailable />;
  }
  const { application, currentResume, notes, profile } = loaded.data;

  if (!application) {
    notFound();
  }

  const updateAction = updateApplication.bind(null, application.id);
  const radarEval =
    !application.archivedAt && application.status !== "REJECTED"
      ? evaluateApplicationRadar(application)
      : null;
  const radarItem = radarEval
    ? {
        id: application.id,
        company: application.company,
        role: application.role,
        url: application.url,
        status: application.status,
        urgency: radarEval.urgency,
        isGhosted: radarEval.isGhosted,
        reason: radarEval.reason,
        daysSinceTouch: radarEval.daysSinceTouch,
        followUpDateValue: toDateInputValue(
          application.followUpAt ?? radarEval.nextFollowUpAt
        ),
        nextFollowUpLabel: (
          application.followUpAt ?? radarEval.nextFollowUpAt
        )?.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        }) ?? null,
        lastFollowedUpLabel:
          application.lastFollowedUpAt?.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
          }) ?? null,
        draft: buildFollowUpDraft(application, profile),
      }
    : null;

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

      {radarItem ? (
        <Card>
          <CardHeader>
            <CardTitle>Follow-up &amp; email draft</CardTitle>
            <CardDescription>
              Auto-scheduled check-in with a tailored follow-up template using
              your profile details.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <RadarCard
              item={radarItem}
              compact
              defaultExpanded={radarItem.urgency === "overdue"}
            />
          </CardContent>
        </Card>
      ) : null}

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
            Permanently removes this application and its notes. This cannot be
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
