import Link from "next/link";
import { Compass, Plus } from "lucide-react";
import { AnalyticsDashboard } from "@/components/analytics-dashboard";
import { DatabaseUnavailable } from "@/components/database-unavailable";
import { PageShell } from "@/components/page-shell";
import { buttonVariants } from "@/components/ui/button";
import { computePipelineAnalytics } from "@/lib/analytics";
import { requireUserId } from "@/lib/current-user";
import { runDb } from "@/lib/db";
import { listUserResumes } from "@/lib/resumes";

export const dynamic = "force-dynamic";

export default async function ApplicationsAnalyticsPage() {
  const userId = await requireUserId();

  const loaded = await runDb((db) =>
    Promise.all([
      db.application.findMany({
        where: { userId, archivedAt: null },
        select: {
          id: true,
          status: true,
          appliedAt: true,
          createdAt: true,
          updatedAt: true,
          archivedAt: true,
          workMode: true,
          salaryRange: true,
          interviewAt: true,
          lastFollowedUpAt: true,
          resumeId: true,
          company: true,
        },
      }),
      listUserResumes(userId),
    ])
  );

  if (!loaded.ok) {
    return <DatabaseUnavailable />;
  }

  const [applications, resumes] = loaded.data;
  const analytics = computePipelineAnalytics(applications, resumes);

  return (
    <PageShell>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Pipeline Analytics
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Conversion funnel, weekly velocity, work modes, and resume version
            performance.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/applications/discover"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Compass className="size-3.5" />
            Discover
          </Link>
          <span className="hidden lg:inline-flex">
            <Link
              href="/applications/new"
              className={buttonVariants({ size: "sm" })}
            >
              <Plus className="size-3.5" />
              Add application
            </Link>
          </span>
        </div>
      </div>

      <AnalyticsDashboard analytics={analytics} />
    </PageShell>
  );
}
