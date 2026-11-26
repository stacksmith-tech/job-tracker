import Link from "next/link";
import { DatabaseUnavailable } from "@/components/database-unavailable";
import { ImportCsvForm } from "@/components/import-csv-form";
import {
  InteractiveBoard,
  type BoardCardData,
} from "@/components/interactive-board";
import { MomentumStrip } from "@/components/momentum-strip";
import { buttonVariants } from "@/components/ui/button";
import {
  applicationsHref,
  parseApplicationListQuery,
} from "@/lib/application-query";
import {
  formatApplicationDate,
  toDateInputValue,
} from "@/lib/application-status";
import { requireUserId } from "@/lib/current-user";
import { runDb } from "@/lib/db";
import { computeWeeklyMomentum } from "@/lib/momentum";
import {
  buildFollowUpDraft,
  evaluateApplicationRadar,
} from "@/lib/pipeline-radar";

export const dynamic = "force-dynamic";

export default async function ApplicationsBoardPage({
  searchParams,
}: {
  searchParams: Promise<{ archived?: string }>;
}) {
  const userId = await requireUserId();
  const { archived } = parseApplicationListQuery(await searchParams);

  const loaded = await runDb((db) =>
    Promise.all([
      db.application.findMany({
        where: {
          userId,
          archivedAt: archived ? { not: null } : null,
        },
        include: {
          timelineNotes: {
            orderBy: { createdAt: "desc" },
            take: 15,
            select: { id: true, body: true, createdAt: true },
          },
        },
        orderBy: { updatedAt: "desc" },
      }),
      db.application.count({ where: { userId, archivedAt: { not: null } } }),
      db.application.count({ where: { userId, archivedAt: null } }),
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
      db.application.findMany({
        where: { userId },
        select: {
          id: true,
          company: true,
          role: true,
          url: true,
          status: true,
          appliedAt: true,
          followUpAt: true,
          lastFollowedUpAt: true,
          archivedAt: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
    ])
  );

  if (!loaded.ok) {
    return <DatabaseUnavailable />;
  }

  const [applications, archivedCount, activeCount, profile, allForMomentum] =
    loaded.data;
  const now = new Date();
  const momentum = computeWeeklyMomentum(allForMomentum, now);

  const cards: BoardCardData[] = applications.map((application) => {
    const radarEval =
      !archived && application.status !== "REJECTED"
        ? evaluateApplicationRadar(application, now)
        : null;

    const nextFollowUp =
      application.followUpAt ?? radarEval?.nextFollowUpAt ?? null;
    const isUpcomingInterview = Boolean(
      application.interviewAt &&
        application.interviewAt.getTime() >= now.getTime() - 2 * 60 * 60 * 1000
    );
    const interviewLabel = application.interviewAt
      ? application.interviewAt.toLocaleString("en-US", {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })
      : null;

    return {
      id: application.id,
      company: application.company,
      role: application.role,
      url: application.url,
      status: application.status,
      location: application.location,
      workMode: application.workMode,
      salaryRange: application.salaryRange,
      interviewAt: application.interviewAt?.toISOString() ?? null,
      interviewRound: application.interviewRound,
      interviewLabel,
      isUpcomingInterview,
      dateLabel: formatApplicationDate(
        application.appliedAt,
        application.createdAt
      ),
      archived,
      radar: radarEval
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
            followUpDateValue: toDateInputValue(nextFollowUp),
            nextFollowUpLabel:
              nextFollowUp?.toLocaleDateString("en-US", {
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
        : null,
      notes: application.timelineNotes.map((note) => ({
        id: note.id,
        body: note.body,
        createdAt: note.createdAt.toISOString(),
      })),
    };
  });

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto flex w-full max-w-[90rem] flex-1 flex-col gap-4 px-4 pt-4 pb-24 outline-none sm:gap-6 sm:px-6 sm:pt-6 lg:pb-8"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Board
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            {archived
              ? "Archived cards only. Restore to put them back on the active board."
              : "Drag cards between stages or click any card to open quick notes & follow-up drafts."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {archivedCount > 0 || archived ? (
            <Link
              href={applicationsHref("/applications/board", {
                archived: !archived,
              })}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              {archived
                ? `Show active (${activeCount})`
                : `Show archived (${archivedCount})`}
            </Link>
          ) : null}
          <ImportCsvForm />
        </div>
      </div>

      {!archived && activeCount > 0 ? (
        <MomentumStrip metrics={momentum} />
      ) : null}

      {applications.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed py-12 text-center">
          <p className="font-medium">
            {archived ? "No archived applications" : "No applications yet"}
          </p>
          <p className="text-sm text-muted-foreground">
            {archived
              ? "Archive a card from the active board to see it here."
              : "Add one to see it on the board."}
          </p>
          {archived ? (
            <Link
              href="/applications/board"
              className={buttonVariants({ variant: "outline" })}
            >
              Show active
            </Link>
          ) : (
            <Link href="/applications/new" className={buttonVariants()}>
              Add your first application
            </Link>
          )}
        </div>
      ) : (
        <InteractiveBoard initialItems={cards} archived={archived} />
      )}
    </main>
  );
}
