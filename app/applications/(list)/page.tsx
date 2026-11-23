import Link from "next/link";
import { ApplicationFilters } from "@/components/application-filters";
import { ArchiveApplicationButton } from "@/components/archive-application-button";
import { DeleteApplicationButton } from "@/components/delete-application-button";
import { ImportCsvForm } from "@/components/import-csv-form";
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
    ])
  );
  if (!loaded.ok) {
    return <DatabaseUnavailable />;
  }
  const [applications, activeCount, archivedCount] = loaded.data;
  const totalCount = archived ? archivedCount : activeCount;
  const now = new Date();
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
                  className={buttonVariants({ variant: "outline", size: "sm" })}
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
                    <TableCell className="max-w-[12rem] font-semibold">
                      <span className="block truncate" title={application.company}>
                        {application.company}
                      </span>
                    </TableCell>
                    <TableCell className="max-w-[14rem] text-muted-foreground">
                      <span className="block truncate" title={application.role}>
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
                            const radar = evaluateApplicationRadar(application, now);
                            if (radar.urgency === "overdue") {
                              return (
                                <Link href="/applications/radar">
                                  <Badge
                                    variant="outline"
                                    className={
                                      radar.isGhosted
                                        ? "border-red-500/30 bg-red-500/10 text-red-700"
                                        : "border-amber-500/35 bg-amber-500/15 text-amber-800"
                                    }
                                  >
                                    {radar.isGhosted ? "Ghosted?" : "Follow up"}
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
