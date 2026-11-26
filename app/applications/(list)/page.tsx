import Link from "next/link";
import { ApplicationFilters } from "@/components/application-filters";
import { ArchiveApplicationButton } from "@/components/archive-application-button";
import { CompanyAvatar } from "@/components/company-avatar";
import { DeleteApplicationButton } from "@/components/delete-application-button";
import { ImportCsvForm } from "@/components/import-csv-form";
import { MomentumStrip } from "@/components/momentum-strip";
import { RestoreApplicationButton } from "@/components/restore-application-button";
import { VisitLink } from "@/components/visit-link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ApplicationStatus } from "@prisma/client";
import { PageShell } from "@/components/page-shell";
import {
  formatApplicationDate,
  statusBadgeClass,
  statusLabel,
  statusVariant,
} from "@/lib/application-status";
import {
  applicationListWhere,
  applicationsHref,
  parseApplicationListQuery,
} from "@/lib/application-query";
import { requireUserId } from "@/lib/current-user";
import { runDb } from "@/lib/db";
import { computeWeeklyMomentum } from "@/lib/momentum";
import { evaluateApplicationRadar } from "@/lib/pipeline-radar";
import { DatabaseUnavailable } from "@/components/database-unavailable";

export const dynamic = "force-dynamic";

export default async function ApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; archived?: string }>;
}) {
  const userId = await requireUserId();
  const { q, status, archived } = parseApplicationListQuery(await searchParams);
  const hasFilters = Boolean(q || status);

  const where = applicationListWhere(userId, q, status, archived);
  const loaded = await runDb((db) =>
    Promise.all([
      db.application.findMany({
        where,
        orderBy: { createdAt: "desc" },
      }),
      db.application.count({ where: { userId, archivedAt: null } }),
      db.application.count({ where: { userId, archivedAt: { not: null } } }),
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
  const [applications, activeCount, archivedCount, allForMomentum] = loaded.data;
  const totalCount = archived ? archivedCount : activeCount;
  const now = new Date();
  const momentum = computeWeeklyMomentum(allForMomentum, now);
  const overdueInView = archived
    ? 0
    : applications.filter((app) => {
        const { urgency } = evaluateApplicationRadar(app, now);
        return urgency === "overdue" || urgency === "due_soon";
      }).length;

  const description = describeResults({
    shown: applications.length,
    total: totalCount,
    q,
    status,
    archived,
  });

  return (
    <PageShell>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Applications</h1>
          <p className="text-sm text-muted-foreground">
            {archived
              ? "Archived applications only. Restore to put them back on the list and board."
              : "Track roles from wishlist through offer."}
          </p>
        </div>
        <ImportCsvForm />
      </div>

      {!archived && activeCount > 0 ? (
        <MomentumStrip metrics={momentum} />
      ) : null}

      {!archived && overdueInView > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-sm">
          <p className="font-medium text-amber-950 dark:text-amber-200">
            {overdueInView}{" "}
            {overdueInView === 1
              ? "application needs a follow-up"
              : "applications need a follow-up"}
            . Ready-to-send email drafts are waiting in Radar.
          </p>
          <Link
            href="/applications/radar"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Open Follow-Up Radar
          </Link>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{archived ? "Archived applications" : "All applications"}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {activeCount + archivedCount > 0 ? (
            <div className="flex flex-col gap-3">
              <ApplicationFilters
                key={`${q}::${status ?? "ALL"}::${archived ? "1" : "0"}`}
                q={q}
                status={status}
                archived={archived}
              />
              {archivedCount > 0 || archived ? (
                <Link
                  href={applicationsHref("/applications", {
                    q,
                    status,
                    archived: !archived,
                  })}
                  className={`${buttonVariants({ variant: "outline", size: "sm" })} self-start`}
                >
                  {archived
                    ? `Show active (${activeCount})`
                    : `Show archived (${archivedCount})`}
                </Link>
              ) : null}
            </div>
          ) : null}

          {activeCount + archivedCount === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-12 text-center">
              <div>
                <p className="font-medium">No applications yet</p>
                <p className="text-sm text-muted-foreground">
                  Add one to start tracking.
                </p>
              </div>
              <Link href="/applications/new" className={buttonVariants()}>
                Add your first application
              </Link>
            </div>
          ) : applications.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-12 text-center">
              <div>
                <p className="font-medium">
                  {archived
                    ? "No archived applications"
                    : "No matching applications"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {archived
                    ? "Archive an application from the list or board to see it here."
                    : "Nothing matches this search and status. Clear filters to see all applications."}
                </p>
              </div>
              {hasFilters ? (
                <Link
                  href={applicationsHref("/applications", { archived })}
                  className={buttonVariants({ variant: "outline" })}
                >
                  Clear filters
                </Link>
              ) : null}
            </div>
          ) : (
            <>
              {/* Mobile stacked compact cards (zero horizontal table scroll) */}
              <div className="flex flex-col gap-2.5 md:hidden">
                {applications.map((application) => {
                  const radar = archived
                    ? null
                    : evaluateApplicationRadar(application, now);
                  return (
                    <article
                      key={application.id}
                      className="flex flex-col gap-2 rounded-lg border bg-background p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <CompanyAvatar
                            company={application.company}
                            url={application.url}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <Link
                              href={`/applications/${application.id}`}
                              className="block truncate font-semibold leading-snug hover:underline"
                            >
                              {application.company}
                            </Link>
                            <p className="truncate text-xs text-muted-foreground">
                              {application.role}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {formatApplicationDate(
                            application.appliedAt,
                            application.createdAt
                          )}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge
                          variant={statusVariant(application.status)}
                          className={statusBadgeClass(application.status)}
                        >
                          {statusLabel(application.status)}
                        </Badge>
                        {archived ? (
                          <Badge variant="outline">Archived</Badge>
                        ) : radar?.urgency === "overdue" ? (
                          <Link href="/applications/radar">
                            <Badge
                              variant="outline"
                              className={
                                radar.isGhosted
                                  ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                                  : "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                              }
                            >
                              {radar.isGhosted ? "Ghosted?" : "Follow up"}
                            </Badge>
                          </Link>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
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
                          <RestoreApplicationButton
                            id={application.id}
                            size="xs"
                          />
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
                    </article>
                  );
                })}
              </div>

              {/* Tablet & desktop table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Company</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {applications.map((application) => (
                      <TableRow key={application.id}>
                        <TableCell className="max-w-[14rem] font-semibold">
                          <Link
                            href={`/applications/${application.id}`}
                            className="flex items-center gap-2.5 hover:underline"
                            title={application.company}
                          >
                            <CompanyAvatar
                              company={application.company}
                              url={application.url}
                              size="sm"
                            />
                            <span className="block truncate">
                              {application.company}
                            </span>
                          </Link>
                        </TableCell>
                        <TableCell className="max-w-[14rem] text-muted-foreground">
                          <span
                            className="block truncate"
                            title={application.role}
                          >
                            {application.role}
                          </span>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1">
                            <Badge
                              variant={statusVariant(application.status)}
                              className={statusBadgeClass(application.status)}
                            >
                              {statusLabel(application.status)}
                            </Badge>
                            {archived ? (
                              <Badge variant="outline">Archived</Badge>
                            ) : (() => {
                                const radar = evaluateApplicationRadar(
                                  application,
                                  now
                                );
                                if (radar.urgency === "overdue") {
                                  return (
                                    <Link href="/applications/radar">
                                      <Badge
                                        variant="outline"
                                        className={
                                          radar.isGhosted
                                            ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                                            : "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                                        }
                                      >
                                        {radar.isGhosted
                                          ? "Ghosted?"
                                          : "Follow up"}
                                      </Badge>
                                    </Link>
                                  );
                                }
                                return null;
                              })()}
                          </div>
                        </TableCell>
                        <TableCell>
                          {formatApplicationDate(
                            application.appliedAt,
                            application.createdAt
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            <VisitLink url={application.url} />
                            <Link
                              href={`/applications/${application.id}`}
                              className={buttonVariants({
                                variant: "outline",
                                size: "sm",
                              })}
                            >
                              Edit
                            </Link>
                            {archived ? (
                              <RestoreApplicationButton
                                id={application.id}
                                size="sm"
                              />
                            ) : (
                              <ArchiveApplicationButton
                                id={application.id}
                                company={application.company}
                                size="sm"
                              />
                            )}
                            <DeleteApplicationButton
                              id={application.id}
                              company={application.company}
                              size="sm"
                            />
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </PageShell>
  );
}

function describeResults({
  shown,
  total,
  q,
  status,
  archived,
}: {
  shown: number;
  total: number;
  q: string;
  status?: ApplicationStatus;
  archived: boolean;
}) {
  if (total === 0) {
    return archived ? "No archived applications." : "No applications yet.";
  }

  const filters: string[] = [];
  if (status) filters.push(`status ${statusLabel(status)}`);
  if (q) filters.push(`“${q}”`);
  const noun = archived
    ? `archived application${total === 1 ? "" : "s"}`
    : `application${total === 1 ? "" : "s"}`;

  if (filters.length === 0) {
    return `${total} ${noun}`;
  }

  return `${shown} of ${total} matching ${filters.join(" and ")}`;
}
