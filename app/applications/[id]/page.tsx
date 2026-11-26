import Link from "next/link";
import { notFound } from "next/navigation";
import type { WorkMode } from "@prisma/client";
import {
  Banknote,
  CalendarPlus,
  Download,
  FileText,
  Globe2,
  MapPin,
} from "lucide-react";
import { updateApplication } from "@/app/actions/applications";
import { ApplicationForm } from "@/components/application-form";
import { ApplicationNotes } from "@/components/application-notes";
import { Badge } from "@/components/ui/badge";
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
import { listUserResumes } from "@/lib/resumes";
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

function workModeLabel(mode: WorkMode): string {
  switch (mode) {
    case "REMOTE":
      return "Remote";
    case "HYBRID":
      return "Hybrid";
    case "ONSITE":
      return "On-site";
  }
}

function workModeBadgeClass(mode: WorkMode): string {
  switch (mode) {
    case "REMOTE":
      return "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300";
    case "HYBRID":
      return "border-sky-500/35 bg-sky-500/10 text-sky-800 dark:text-sky-300";
    case "ONSITE":
      return "border-violet-500/35 bg-violet-500/10 text-violet-800 dark:text-violet-300";
  }
}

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
      include: {
        resume: {
          select: { id: true, label: true, fileName: true },
        },
      },
    });
    if (!application) {
      return {
        application: null,
        resumes: [],
        notes: [],
        profile: null,
      };
    }
    await migrateLegacyNotes(userId, application.id);
    const [resumes, notes, profile] = await Promise.all([
      listUserResumes(userId).then((items) =>
        items.map((resume) => ({
          id: resume.id,
          label: resume.label,
          fileName: resume.fileName,
          isDefault: resume.isDefault,
        }))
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
    return { application, resumes, notes: notes ?? [], profile };
  });
  if (!loaded.ok) {
    return <DatabaseUnavailable />;
  }
  const { application, resumes, notes, profile } = loaded.data;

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
        nextFollowUpLabel:
          (application.followUpAt ?? radarEval.nextFollowUpAt)?.toLocaleDateString(
            "en-US",
            {
              month: "short",
              day: "numeric",
            }
          ) ?? null,
        lastFollowedUpLabel:
          application.lastFollowedUpAt?.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
          }) ?? null,
        draft: buildFollowUpDraft(application, profile),
      }
    : null;

  const hasStructuredMeta = Boolean(
    application.workMode ||
      application.location ||
      application.salaryRange ||
      application.resume
  );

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

        {hasStructuredMeta ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {application.workMode ? (
              <Badge
                variant="outline"
                className={workModeBadgeClass(application.workMode)}
              >
                <Globe2 aria-hidden="true" className="mr-1 size-3" />
                {workModeLabel(application.workMode)}
              </Badge>
            ) : null}
            {application.location ? (
              <Badge variant="secondary">
                <MapPin aria-hidden="true" className="mr-1 size-3" />
                {application.location}
              </Badge>
            ) : null}
            {application.salaryRange ? (
              <Badge variant="outline">
                <Banknote aria-hidden="true" className="mr-1 size-3" />
                {application.salaryRange}
              </Badge>
            ) : null}
            {application.resume ? (
              <a
                href={`/api/resumes/${application.resume.id}`}
                className="inline-flex items-center gap-1.5 rounded-full border bg-muted/50 px-2.5 py-0.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                title={`Download ${application.resume.fileName}`}
              >
                <FileText aria-hidden="true" className="size-3 text-muted-foreground" />
                <span>
                  {application.resume.label} ({application.resume.fileName})
                </span>
                <Download aria-hidden="true" className="size-3 text-muted-foreground" />
              </a>
            ) : null}
          </div>
        ) : null}

        <div className="mt-3">
          {postingUrl(application.url) ? (
            <VisitLink url={application.url} />
          ) : (
            <p className="text-sm text-muted-foreground">No link</p>
          )}
        </div>
      </div>

      {application.interviewAt ? (
        <section
          aria-label="Interview schedule"
          className="flex flex-col gap-3 rounded-xl border border-sky-500/35 bg-sky-500/10 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold tracking-wide text-sky-900 uppercase dark:text-sky-200">
                Interview Schedule
              </span>
              {application.interviewRound ? (
                <Badge
                  variant="outline"
                  className="border-sky-500/40 bg-background/70 text-sky-900 dark:text-sky-200"
                >
                  {application.interviewRound}
                </Badge>
              ) : null}
            </div>
            <p className="text-sm font-semibold text-foreground">
              <time
                dateTime={application.interviewAt.toISOString()}
                suppressHydrationWarning
              >
                {application.interviewAt.toLocaleString("en-US", {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </time>
            </p>
            {application.location ? (
              <p className="text-xs text-muted-foreground">
                Location: {application.location}
              </p>
            ) : null}
          </div>
          <a
            href={`/api/applications/${application.id}/calendar`}
            download
            className={buttonVariants({ size: "sm" })}
          >
            <CalendarPlus aria-hidden="true" className="size-4" />
            Add to Calendar (.ics)
          </a>
        </section>
      ) : null}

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
            resumes={resumes}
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
