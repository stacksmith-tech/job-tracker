import Link from "next/link";
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  Compass,
  Flame,
  MessagesSquare,
  Trophy,
} from "lucide-react";
import type { MomentumMetrics } from "@/lib/momentum";

export function MomentumStrip({ metrics }: { metrics: MomentumMetrics }) {
  const goalMet = metrics.weeklyAppliedCount >= metrics.weeklyGoal;

  return (
    <section
      aria-label="Weekly momentum"
      className="flex flex-col gap-3 rounded-2xl border bg-card/85 p-3.5 shadow-xs backdrop-blur-sm sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 sm:px-4 sm:py-3"
    >
      {/* Weekly goal progress */}
      <div className="flex min-w-[14rem] flex-1 flex-col gap-1.5 sm:max-w-xs">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
            {goalMet ? (
              <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Flame className="size-3.5 text-amber-500" />
            )}
            <span>Weekly momentum</span>
          </span>
          <span className="font-semibold tabular-nums">
            {metrics.weeklyAppliedCount} / {metrics.weeklyGoal}{" "}
            <span className="font-normal text-muted-foreground">applied</span>
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Weekly applications goal"
          aria-valuenow={metrics.weeklyAppliedCount}
          aria-valuemin={0}
          aria-valuemax={metrics.weeklyGoal}
          className="h-2 w-full overflow-hidden rounded-full bg-muted"
        >
          <div
            style={{ width: `${Math.max(metrics.weeklyProgressPct, metrics.weeklyAppliedCount > 0 ? 8 : 0)}%` }}
            className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-500 transition-all duration-500"
          />
        </div>
      </div>

      {/* Live pipeline pills */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 rounded-full border bg-sky-500/[0.08] px-2.5 py-1 font-medium text-sky-800 dark:text-sky-300">
          <MessagesSquare className="size-3.5" />
          <span>
            {metrics.interviewCount}{" "}
            {metrics.interviewCount === 1 ? "interview" : "interviews"}
          </span>
        </span>

        {metrics.offerCount > 0 ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-1 font-medium text-emerald-800 dark:text-emerald-300">
            <Trophy className="size-3.5" />
            <span>
              {metrics.offerCount}{" "}
              {metrics.offerCount === 1 ? "offer" : "offers"}
            </span>
          </span>
        ) : null}

        {metrics.attentionCount > 0 ? (
          <Link
            href="/applications/radar"
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/12 px-2.5 py-1 font-medium text-amber-900 transition-colors hover:bg-amber-500/20 dark:text-amber-200"
          >
            <BellRing className="size-3.5" />
            <span>
              {metrics.attentionCount} follow-up
              {metrics.attentionCount === 1 ? "" : "s"} due
            </span>
          </Link>
        ) : metrics.nextCheckIn ? (
          <Link
            href="/applications/radar"
            className="inline-flex items-center gap-1.5 rounded-full border bg-muted/50 px-2.5 py-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <CalendarClock className="size-3.5" />
            <span className="max-w-[11rem] truncate">
              Next: {metrics.nextCheckIn.company} ·{" "}
              {metrics.nextCheckIn.dateLabel}
            </span>
          </Link>
        ) : null}

        <Link
          href="/applications/discover"
          className="inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-1 font-medium text-foreground transition-colors hover:bg-muted"
        >
          <Compass className="size-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Discover</span>
        </Link>
      </div>
    </section>
  );
}
