import Link from "next/link";
import { ArchiveApplicationButton } from "@/components/archive-application-button";
import { BoardColumns } from "@/components/board-columns";
import { BoardStatusButtons } from "@/components/board-status-buttons";
import { DeleteApplicationButton } from "@/components/delete-application-button";
import { ImportCsvForm } from "@/components/import-csv-form";
import { RestoreApplicationButton } from "@/components/restore-application-button";
import { VisitLink } from "@/components/visit-link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  APPLICATION_STATUSES,
  formatApplicationDate,
  statusBadgeClass,
  statusLabel,
  statusVariant,
} from "@/lib/application-status";
import { applicationsHref, parseApplicationListQuery } from "@/lib/application-query";
import { requireUserId } from "@/lib/current-user";
import { runDb } from "@/lib/db";
import { evaluateApplicationRadar } from "@/lib/pipeline-radar";
import { DatabaseUnavailable } from "@/components/database-unavailable";
import type { Application, ApplicationStatus } from "@prisma/client";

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
        orderBy: { updatedAt: "desc" },
      }),
      db.application.count({ where: { userId, archivedAt: { not: null } } }),
      db.application.count({ where: { userId, archivedAt: null } }),
    ])
  );
  if (!loaded.ok) {
    return <DatabaseUnavailable />;
  }
  const [applications, archivedCount, activeCount] = loaded.data;

  const grouped = Object.fromEntries(
    APPLICATION_STATUSES.map((status) => [
      status,
      applications.filter((application) => application.status === status),
    ])
  ) as Record<ApplicationStatus, Application[]>;

  const columnSlots = APPLICATION_STATUSES.map((status) => ({
    status,
    label: statusLabel(status),
    count: grouped[status].length,
    column: (
      <section className="flex min-h-[16rem] flex-col rounded-xl border bg-muted/30 xl:min-h-[24rem]">
        <header className="flex items-center justify-between gap-2 border-b px-3 py-2">
          <h2 className="text-sm font-medium">
            {statusLabel(status)} ({grouped[status].length})
          </h2>
          <Badge
            variant={statusVariant(status)}
            className={statusBadgeClass(status)}
          >
            {statusLabel(status)}
          </Badge>
        </header>
        <div className="flex flex-1 flex-col gap-2 p-3">
          {grouped[status].length === 0 ? (
            <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
              No {statusLabel(status).toLowerCase()} applications
            </p>
          ) : (
            grouped[status].map((application) => {
              const radar = archived
                ? null
                : evaluateApplicationRadar(application);
              return (
                <article
                  key={application.id}
                  className="rounded-lg border bg-background p-3 shadow-sm"
                >
                  <p
                    className="truncate font-semibold leading-snug"
                    title={application.company}
                  >
                    {application.company}
                  </p>
                  <p
                    className="truncate text-sm text-muted-foreground"
                    title={application.role}
                  >
                    {application.role}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatApplicationDate(
                      application.appliedAt,
                      application.createdAt
                    )}
                  </p>
                  {radar &&
                  (radar.urgency === "overdue" ||
                    radar.urgency === "due_soon") ? (
                    <div className="mt-2">
                      <Link href="/applications/radar">
                        <Badge
                          variant="outline"
                          className={
                            radar.isGhosted
                              ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                              : radar.urgency === "overdue"
                                ? "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                                : "border-sky-500/35 bg-sky-500/15 text-sky-800 dark:text-sky-300"
                          }
                        >
                          {radar.isGhosted
                            ? `Ghosted? · ${radar.daysSinceTouch}d`
                            : radar.urgency === "overdue"
                              ? "Follow up due"
                              : "Follow up soon"}
                        </Badge>
                      </Link>
                    </div>
                  ) : radar?.nextFollowUpAt ? (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Check-in{" "}
                      {radar.nextFollowUpAt.toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      })}
                    </p>
                  ) : null}
                  {archived ? (
                    <Badge variant="outline" className="mt-2">
                      Archived
                    </Badge>
                  ) : null}
                  <div className="mt-3 flex flex-wrap items-center gap-1">
                    <VisitLink url={application.url} size="xs" />
                    <Link
                      href={`/applications/${application.id}`}
                      className={buttonVariants({
                        variant: "outline",
                        size: "xs",
                      })}
                    >
                      Edit
                    </Link>
                    {archived ? (
                      <RestoreApplicationButton id={application.id} size="xs" />
                    ) : (
                      <ArchiveApplicationButton
                        id={application.id}
                        company={application.company}
                        size="xs"
                      />
                    )}
                    <DeleteApplicationButton
                      id={application.id}
                      company={application.company}
                      size="xs"
                    />
                  </div>
                  <div className="mt-2">
                    <BoardStatusButtons
                      id={application.id}
                      status={application.status}
                    />
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>
    ),
  }));

  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-1 flex-col gap-4 px-4 pt-4 pb-24 sm:gap-6 sm:px-6 sm:pt-6 lg:pb-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Board
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            {archived
              ? "Archived cards only. Restore to put them back on the active board."
              : "Move cards between statuses. Tap a stage tab on smaller screens."}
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
          <span className="hidden lg:inline-flex">
            <Link
              href="/applications/new"
              className={buttonVariants({ size: "sm" })}
            >
              Add application
            </Link>
          </span>
        </div>
      </div>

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
        <BoardColumns columns={columnSlots} />
      )}
    </main>
  );
}
