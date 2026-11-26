import Link from "next/link";
import {
  Activity,
  AlertCircle,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Ghost,
  Mail,
  TrendingUp,
} from "lucide-react";
import { DatabaseUnavailable } from "@/components/database-unavailable";
import { PageShell } from "@/components/page-shell";
import {
  RadarCard,
  UpcomingInterviewCard,
  type RadarCardItem,
  type UpcomingInterviewCardItem,
} from "@/components/radar-card";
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
  classifyPipelineRadar,
  computePipelineMetrics,
  evaluateApplicationRadar,
} from "@/lib/pipeline-radar";

export const dynamic = "force-dynamic";

const STAGE_BAR_COLORS: Record<string, string> = {
  WISHLIST: "bg-violet-500",
  APPLIED: "bg-indigo-500",
  INTERVIEW: "bg-sky-500",
  OFFER: "bg-emerald-500",
  REJECTED: "bg-rose-500/85",
};

function formatShortDate(date: Date | null): string | null {
  if (!date) return null;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function formatUtcInterviewDate(date: Date): string {
  return date.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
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
          weeklyDigestOptIn: true,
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
  const classified = classifyPipelineRadar(allApplications, now);

  const upcomingInterviewItems: UpcomingInterviewCardItem[] =
    classified.upcomingInterviews.map((entry) => ({
      id: entry.application.id,
      company: entry.application.company,
      role: entry.application.role,
      url: entry.application.url,
      location: entry.location,
      interviewAtIso: entry.interviewAt.toISOString(),
      interviewAtFallbackLabel: formatUtcInterviewDate(entry.interviewAt),
      interviewRound: entry.interviewRound,
      isHappeningNow: entry.isHappeningNow,
      daysUntil: entry.daysUntil,
    }));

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
        interviewAtLabel: app.interviewAt
          ? formatUtcInterviewDate(app.interviewAt)
          : null,
        interviewRound: app.interviewRound,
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Follow-Up Radar
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Upcoming interviews, auto-scheduled check-ins, stale nudges, and
            follow-up drafts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/settings/profile#weekly-digest"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Mail className="size-3.5" />
            {profile?.weeklyDigestOptIn ? "Weekly digest on" : "Weekly digest"}
          </Link>
          {!profile?.fullName ? (
            <Link
              href="/settings/profile"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Add signature
            </Link>
          ) : null}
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

      {upcomingInterviewItems.length > 0 ? (
        <section
          aria-labelledby="upcoming-interviews-heading"
          className="flex flex-col gap-3 rounded-2xl border border-sky-500/30 bg-sky-500/[0.04] p-4 dark:bg-sky-500/[0.07]"
        >
          <div>
            <h2
              id="upcoming-interviews-heading"
              className="flex items-center gap-2 text-lg font-semibold tracking-tight text-sky-950 dark:text-sky-100"
            >
              <CalendarClock className="size-4 text-sky-600 dark:text-sky-400" />
              Upcoming Interviews ({upcomingInterviewItems.length})
            </h2>
            <p className="text-sm text-muted-foreground">
              Scheduled over the next 14 days — export any interview to your
              calendar in one click.
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            {upcomingInterviewItems.map((item) => (
              <UpcomingInterviewCard key={item.id} item={item} />
            ))}
          </div>
        </section>
      ) : null}

      <section className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        <Card size="sm">
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center justify-between text-xs">
              <span>Needs follow-up</span>
              <BellRing className="size-3.5 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-xl font-semibold sm:text-2xl">
              {metrics.needsAttentionCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground sm:text-xs">
            {metrics.overdueCount > 0
              ? `${metrics.overdueCount} overdue · ${metrics.dueSoonCount} due soon`
              : metrics.dueSoonCount > 0
                ? `${metrics.dueSoonCount} due within 48h`
                : "No overdue follow-ups"}
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center justify-between text-xs">
              <span>Active pipeline</span>
              <Activity className="size-3.5 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-xl font-semibold sm:text-2xl">
              {metrics.activeTotal}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground sm:text-xs">
            {metrics.stageCounts.INTERVIEW} interview ·{" "}
            {metrics.stageCounts.OFFER} offer
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center justify-between text-xs">
              <span>Response rate</span>
              <TrendingUp className="size-3.5 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-xl font-semibold sm:text-2xl">
              {metrics.responseRatePct === null
                ? "—"
                : `${metrics.responseRatePct}%`}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground sm:text-xs">
            {metrics.submittedCount > 0
              ? `${metrics.respondedCount}/${metrics.submittedCount} interviewed`
              : "Apply to track rate"}
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center justify-between text-xs">
              <span>Stale / Ghosted</span>
              <Ghost className="size-3.5 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-xl font-semibold sm:text-2xl">
              {metrics.ghostedCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground sm:text-xs">
            Silent 14+ days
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
            <div
              role="img"
              aria-label={`Pipeline distribution: ${APPLICATION_STATUSES.map(
                (status) => `${statusLabel(status)} ${metrics.stageCounts[status]}`
              ).join(", ")}`}
              className="flex h-3 w-full overflow-hidden rounded-full bg-muted"
            >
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
            {attentionItems.map((item, index) => (
              <RadarCard
                key={item.id}
                item={item}
                defaultExpanded={index === 0 && item.urgency === "overdue"}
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
