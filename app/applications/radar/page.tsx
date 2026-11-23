import Link from "next/link";
import {
  Activity,
  AlertCircle,
  BellRing,
  CheckCircle2,
  Ghost,
  TrendingUp,
} from "lucide-react";
import { DatabaseUnavailable } from "@/components/database-unavailable";
import { PageShell } from "@/components/page-shell";
import { RadarCard, type RadarCardItem } from "@/components/radar-card";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  APPLICATION_STATUSES,
  statusLabel,
  toDateInputValue,
} from "@/lib/application-status";
import { requireUserId } from "@/lib/current-user";
import { runDb } from "@/lib/db";
import {
  buildFollowUpDraft,
  computePipelineMetrics,
  evaluateApplicationRadar,
} from "@/lib/pipeline-radar";

export const dynamic = "force-dynamic";

const STAGE_BAR_COLORS: Record<string, string> = {
  WISHLIST: "bg-zinc-400",
  APPLIED: "bg-zinc-700",
  INTERVIEW: "bg-sky-600",
  OFFER: "bg-emerald-600",
  REJECTED: "bg-red-500/80",
};

function formatShortDate(date: Date | null): string | null {
  if (!date) return null;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export default async function PipelineRadarPage() {
  const userId = await requireUserId();

  const loaded = await runDb((db) =>
    Promise.all([
      db.application.findMany({
        where: { userId },
        orderBy: { updatedAt: "desc" },
      }),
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
    ])
  );

  if (!loaded.ok) {
    return <DatabaseUnavailable />;
  }

  const [allApplications, profile] = loaded.data;
  const now = new Date();
  const metrics = computePipelineMetrics(allApplications, now);

  const activeEvaluated = allApplications
    .filter((app) => !app.archivedAt && app.status !== "REJECTED")
    .map((app) => {
      const evaluation = evaluateApplicationRadar(app, now);
      const item: RadarCardItem = {
        id: app.id,
        company: app.company,
        role: app.role,
        url: app.url,
        status: app.status,
        urgency: evaluation.urgency,
        isGhosted: evaluation.isGhosted,
        reason: evaluation.reason,
        daysSinceTouch: evaluation.daysSinceTouch,
        followUpDateValue: toDateInputValue(
          app.followUpAt ?? evaluation.nextFollowUpAt
        ),
        nextFollowUpLabel: formatShortDate(
          app.followUpAt ?? evaluation.nextFollowUpAt
        ),
        lastFollowedUpLabel: formatShortDate(app.lastFollowedUpAt),
        draft: buildFollowUpDraft(app, profile),
      };
      return { item, priorityScore: evaluation.priorityScore };
    })
    .sort((a, b) => b.priorityScore - a.priorityScore);

  const attentionItems = activeEvaluated
    .filter(
      ({ item }) => item.urgency === "overdue" || item.urgency === "due_soon"
    )
    .map(({ item }) => item);

  const scheduledItems = activeEvaluated
    .filter(({ item }) => item.urgency === "scheduled")
    .map(({ item }) => item);

  return (
    <PageShell>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Follow-Up Radar
          </h1>
          <p className="text-sm text-muted-foreground">
            Auto-scheduled check-ins, stale application nudges, and ready-to-send
            follow-up drafts.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!profile?.fullName ? (
            <Link
              href="/settings/profile"
              className={buttonVariants({ variant: "outline" })}
            >
              Add profile for email signatures
            </Link>
          ) : null}
          <Link href="/applications/new" className={buttonVariants()}>
            Add application
          </Link>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center justify-between">
              <span>Needs follow-up</span>
              <BellRing className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-2xl font-semibold">
              {metrics.needsAttentionCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {metrics.overdueCount > 0
              ? `${metrics.overdueCount} overdue · ${metrics.dueSoonCount} due soon`
              : metrics.dueSoonCount > 0
                ? `${metrics.dueSoonCount} coming up within 48h`
                : "No overdue follow-ups"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center justify-between">
              <span>Active pipeline</span>
              <Activity className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-2xl font-semibold">
              {metrics.activeTotal}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {metrics.stageCounts.INTERVIEW} interview · {metrics.stageCounts.OFFER}{" "}
            offer
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center justify-between">
              <span>Response rate</span>
              <TrendingUp className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-2xl font-semibold">
              {metrics.responseRatePct === null
                ? "—"
                : `${metrics.responseRatePct}%`}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {metrics.submittedCount > 0
              ? `${metrics.respondedCount} of ${metrics.submittedCount} reached interview`
              : "Apply to roles to track response rate"}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center justify-between">
              <span>Stale / Ghosted</span>
              <Ghost className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-2xl font-semibold">
              {metrics.ghostedCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Applied 14+ days ago with no update
          </CardContent>
        </Card>
      </section>

      {metrics.activeTotal > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Pipeline funnel</CardTitle>
            <CardDescription>
              Distribution across active applications right now.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
              {APPLICATION_STATUSES.map((status) => {
                const count = metrics.stageCounts[status];
                if (count === 0) return null;
                const pct = (count / metrics.activeTotal) * 100;
                return (
                  <div
                    key={status}
                    style={{ width: `${pct}%` }}
                    className={STAGE_BAR_COLORS[status]}
                    title={`${statusLabel(status)}: ${count}`}
                  />
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
              {APPLICATION_STATUSES.map((status) => {
                const count = metrics.stageCounts[status];
                return (
                  <span key={status} className="inline-flex items-center gap-1.5">
                    <span
                      className={`size-2 rounded-full ${STAGE_BAR_COLORS[status]}`}
                    />
                    <span className="font-medium text-foreground">
                      {statusLabel(status)}
                    </span>
                    <span>{count}</span>
                  </span>
                );
              })}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              {attentionItems.length > 0 ? (
                <AlertCircle className="size-4 text-amber-600" />
              ) : (
                <CheckCircle2 className="size-4 text-emerald-600" />
              )}
              Needs attention ({attentionItems.length})
            </h2>
            <p className="text-sm text-muted-foreground">
              Overdue follow-ups, stale roles, and check-ins due within 48 hours.
            </p>
          </div>
        </div>

        {attentionItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed py-10 text-center">
            <CheckCircle2 className="size-6 text-emerald-600" />
            <p className="font-medium">All caught up</p>
            <p className="max-w-md text-sm text-muted-foreground">
              {metrics.activeTotal === 0
                ? "Add an application to automatically schedule follow-ups (7 days after applying, 3 days after an interview)."
                : "No overdue follow-ups right now. Check-ins are scheduled automatically below — you can still draft an email or adjust any reminder date."}
            </p>
            {metrics.activeTotal === 0 ? (
              <Link href="/applications/new" className={buttonVariants()}>
                Add your first application
              </Link>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {attentionItems.map((item) => (
              <RadarCard
                key={item.id}
                item={item}
                defaultExpanded={item.urgency === "overdue"}
              />
            ))}
          </div>
        )}
      </section>

      {scheduledItems.length > 0 ? (
        <section className="flex flex-col gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              Upcoming &amp; on track ({scheduledItems.length})
            </h2>
            <p className="text-sm text-muted-foreground">
              Auto-scheduled reminders. Click Draft email to send early or pick a
              custom check-in date.
            </p>
          </div>
          <div className="flex flex-col gap-3">
            {scheduledItems.map((item) => (
              <RadarCard key={item.id} item={item} />
            ))}
          </div>
        </section>
      ) : null}
    </PageShell>
  );
}
