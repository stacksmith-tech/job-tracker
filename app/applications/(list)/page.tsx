import Link from "next/link";
import { ApplicationFilters } from "@/components/application-filters";
import { DeleteApplicationButton } from "@/components/delete-application-button";
import { ImportCsvForm } from "@/components/import-csv-form";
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
  parseApplicationListQuery,
} from "@/lib/application-query";
import { requireUserId } from "@/lib/current-user";
import { runDb } from "@/lib/db";
import { DatabaseUnavailable } from "@/components/database-unavailable";

export const dynamic = "force-dynamic";

export default async function ApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const userId = await requireUserId();
  const { q, status } = parseApplicationListQuery(await searchParams);
  const hasFilters = Boolean(q || status);

  const where = applicationListWhere(userId, q, status);
  const loaded = await runDb((db) =>
    Promise.all([
      db.application.findMany({
        where,
        orderBy: { createdAt: "desc" },
      }),
      db.application.count({ where: { userId } }),
    ])
  );
  if (!loaded.ok) {
    return <DatabaseUnavailable />;
  }
  const [applications, totalCount] = loaded.data;

  const description = describeResults({
    shown: applications.length,
    total: totalCount,
    q,
    status,
  });

  const exportParams = new URLSearchParams();
  if (q) exportParams.set("q", q);
  if (status) exportParams.set("status", status);
  const exportHref = exportParams.size
    ? `/applications/export?${exportParams.toString()}`
    : "/applications/export";

  return (
    <PageShell>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Applications</h1>
          <p className="text-sm text-muted-foreground">
            Track roles from wishlist through offer.
          </p>
        </div>
        <ImportCsvForm exportHref={exportHref} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All applications</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {totalCount > 0 ? (
            <ApplicationFilters
              key={`${q}::${status ?? "ALL"}`}
              q={q}
              status={status}
            />
          ) : null}

          {totalCount === 0 ? (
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
                <p className="font-medium">No matching applications</p>
                <p className="text-sm text-muted-foreground">
                  Nothing matches this search and status. Clear filters to see
                  all applications.
                </p>
              </div>
              {hasFilters ? (
                <Link
                  href="/applications"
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
                      <Badge
                        variant={statusVariant(application.status)}
                        className={statusBadgeClass(application.status)}
                      >
                        {statusLabel(application.status)}
                      </Badge>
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
}: {
  shown: number;
  total: number;
  q: string;
  status?: ApplicationStatus;
}) {
  if (total === 0) return "No applications yet.";

  const filters: string[] = [];
  if (status) filters.push(`status ${statusLabel(status)}`);
  if (q) filters.push(`“${q}”`);

  if (filters.length === 0) {
    return `${total} application${total === 1 ? "" : "s"}`;
  }

  return `${shown} of ${total} matching ${filters.join(" and ")}`;
}
