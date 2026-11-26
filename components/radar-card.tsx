"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import Link from "next/link";
import type { ApplicationStatus } from "@prisma/client";
import {
  CalendarClock,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Mail,
  MapPin,
  Send,
} from "lucide-react";
import {
  markFollowedUp,
  snoozeFollowUp,
  updateFollowUpDate,
} from "@/app/actions/radar";
import { ArchiveApplicationButton } from "@/components/archive-application-button";
import { CompanyAvatar } from "@/components/company-avatar";
import { useToast } from "@/components/toast-provider";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  statusBadgeClass,
  statusLabel,
  statusVariant,
} from "@/lib/application-status";
import {
  buildMailtoHref,
  type FollowUpDraft,
  type RadarUrgency,
} from "@/lib/pipeline-radar";

export type RadarCardItem = {
  id: string;
  company: string;
  role: string;
  url: string | null;
  status: ApplicationStatus;
  urgency: RadarUrgency;
  isGhosted: boolean;
  reason: string | null;
  daysSinceTouch: number;
  followUpDateValue: string;
  nextFollowUpLabel: string | null;
  lastFollowedUpLabel: string | null;
  interviewAtLabel?: string | null;
  interviewRound?: string | null;
  draft: FollowUpDraft;
};

export type UpcomingInterviewCardItem = {
  id: string;
  company: string;
  role: string;
  url: string | null;
  location: string | null;
  interviewAtIso: string;
  interviewAtFallbackLabel: string;
  interviewRound: string | null;
  isHappeningNow: boolean;
  daysUntil: number;
};

function interviewTimingLabel(isHappeningNow: boolean, daysUntil: number): string {
  if (isHappeningNow) return "In progress";
  if (daysUntil === 0) return "Today";
  if (daysUntil === 1) return "Tomorrow";
  return `In ${daysUntil} days`;
}

const subscribeNoop = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

function formatLocalInterviewDate(iso: string, fallback: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return parsed.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

export function UpcomingInterviewCard({
  item,
}: {
  item: UpcomingInterviewCardItem;
}) {
  const isClient = useSyncExternalStore(
    subscribeNoop,
    getClientSnapshot,
    getServerSnapshot
  );
  const dateLabel = isClient
    ? formatLocalInterviewDate(
        item.interviewAtIso,
        item.interviewAtFallbackLabel
      )
    : item.interviewAtFallbackLabel;

  return (
    <article className="animate-card-enter flex flex-col gap-3 rounded-xl border border-sky-500/35 bg-sky-500/5 p-3 shadow-xs transition-colors hover:border-sky-500/55 sm:flex-row sm:items-center sm:justify-between sm:p-4 dark:bg-sky-500/10">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <CompanyAvatar company={item.company} url={item.url} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/applications/${item.id}`}
              className="truncate text-base font-semibold tracking-tight hover:underline"
            >
              {item.company}
            </Link>
            {item.interviewRound ? (
              <Badge
                variant="outline"
                className="border-sky-500/40 bg-sky-500/15 text-sky-900 dark:text-sky-200"
              >
                {item.interviewRound}
              </Badge>
            ) : null}
            <Badge
              variant="outline"
              className={
                item.isHappeningNow || item.daysUntil === 0
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-200"
                  : "border-foreground/15 bg-background/60 text-foreground"
              }
            >
              {interviewTimingLabel(item.isHappeningNow, item.daysUntil)}
            </Badge>
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">{item.role}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <time
              dateTime={item.interviewAtIso}
              className="inline-flex items-center gap-1 font-medium text-foreground"
            >
              <CalendarClock className="size-3.5 text-sky-600 dark:text-sky-400" />
              {dateLabel}
            </time>
            {item.location ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" />
                {item.location}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <a
          href={`/api/applications/${item.id}/calendar`}
          download
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <CalendarPlus className="size-3.5" />
          Add to Calendar (.ics)
        </a>
        <Link
          href={`/applications/${item.id}`}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          Details
          <ExternalLink className="size-3.5" />
        </Link>
      </div>
    </article>
  );
}

function urgencyBadge(urgency: RadarUrgency, isGhosted: boolean) {
  if (isGhosted) {
    return (
      <Badge
        variant="outline"
        className="border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
      >
        Ghosted?
      </Badge>
    );
  }
  if (urgency === "overdue") {
    return (
      <Badge
        variant="outline"
        className="border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300"
      >
        Follow up
      </Badge>
    );
  }
  if (urgency === "due_soon") {
    return (
      <Badge
        variant="outline"
        className="border-sky-500/35 bg-sky-500/15 text-sky-800 dark:text-sky-300"
      >
        Due soon
      </Badge>
    );
  }
  return <Badge variant="outline">Scheduled</Badge>;
}

export function RadarCard({
  item,
  defaultExpanded = false,
  compact = false,
}: {
  item: RadarCardItem;
  defaultExpanded?: boolean;
  compact?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [subject, setSubject] = useState(item.draft.subject);
  const [body, setBody] = useState(item.draft.body);
  const [lastSyncedDraft, setLastSyncedDraft] = useState(item.draft);
  const [followUpDate, setFollowUpDate] = useState(item.followUpDateValue);
  const [lastSyncedDate, setLastSyncedDate] = useState(item.followUpDateValue);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const copyTimerRef = useRef<number | null>(null);
  const toast = useToast();

  if (lastSyncedDate !== item.followUpDateValue) {
    setLastSyncedDate(item.followUpDateValue);
    setFollowUpDate(item.followUpDateValue);
  }

  if (
    lastSyncedDraft.subject !== item.draft.subject ||
    lastSyncedDraft.body !== item.draft.body
  ) {
    setLastSyncedDraft(item.draft);
    setSubject(item.draft.subject);
    setBody(item.draft.body);
  }

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    const fullText = `Subject: ${subject}\n\n${body}`;
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      toast.success("Follow-up email copied to clipboard");
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy to clipboard.");
    }
  }

  function handleMarkFollowedUp() {
    setError(null);
    startTransition(async () => {
      try {
        await markFollowedUp(item.id);
        toast.success(`Logged follow-up for ${item.company}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not update.");
      }
    });
  }

  function handleSnooze(days: number) {
    setError(null);
    startTransition(async () => {
      try {
        await snoozeFollowUp(item.id, days);
        toast.show(`Snoozed ${item.company} by ${days} days`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not snooze.");
      }
    });
  }

  function handleDateSave(formData: FormData) {
    setError(null);
    startTransition(async () => {
      try {
        await updateFollowUpDate(item.id, formData);
        toast.success("Check-in date updated");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save date.");
      }
    });
  }

  const mailtoHref = buildMailtoHref({ subject, body });

  return (
    <article className="animate-card-enter flex flex-col gap-3 rounded-xl border bg-card p-3 shadow-xs transition-colors hover:border-foreground/15 sm:p-4">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          {!compact ? (
            <CompanyAvatar company={item.company} url={item.url} />
          ) : null}
          <div className="min-w-0 flex-1">
          {!compact ? (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/applications/${item.id}`}
                className="truncate text-base font-semibold tracking-tight hover:underline"
              >
                {item.company}
              </Link>
              <Badge
                variant={statusVariant(item.status)}
                className={statusBadgeClass(item.status)}
              >
                {statusLabel(item.status)}
              </Badge>
              {urgencyBadge(item.urgency, item.isGhosted)}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {urgencyBadge(item.urgency, item.isGhosted)}
              {item.nextFollowUpLabel ? (
                <span className="text-xs text-muted-foreground">
                  Next check-in: {item.nextFollowUpLabel}
                </span>
              ) : null}
            </div>
          )}

          {!compact ? (
            <p className="mt-0.5 text-sm text-muted-foreground">{item.role}</p>
          ) : null}

          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {item.reason ? (
              <span className="inline-flex items-center gap-1 font-medium text-foreground">
                <Clock className="size-3.5 text-muted-foreground" />
                {item.reason}
              </span>
            ) : null}
            {!compact && item.nextFollowUpLabel ? (
              <span className="inline-flex items-center gap-1">
                <CalendarClock className="size-3.5" />
                Next: {item.nextFollowUpLabel}
              </span>
            ) : null}
            {item.interviewAtLabel ? (
              <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300">
                <CalendarClock className="size-3.5" />
                Interview
                {item.interviewRound ? ` (${item.interviewRound})` : ""}:{" "}
                {item.interviewAtLabel}
              </span>
            ) : null}
            {item.lastFollowedUpLabel ? (
              <span>Last followed up: {item.lastFollowedUpLabel}</span>
            ) : null}
          </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant={expanded ? "secondary" : "outline"}
            size="sm"
            aria-expanded={expanded}
            aria-controls={`draft-panel-${item.id}`}
            onClick={() => setExpanded((prev) => !prev)}
          >
            <Mail className="size-3.5" />
            {expanded ? "Hide draft" : "Draft email"}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={isPending}
            onClick={handleMarkFollowedUp}
          >
            <CheckCircle2 className="size-3.5" />
            {isPending ? "Saving…" : "Mark followed up"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isPending}
            onClick={() => handleSnooze(7)}
          >
            Snooze +7d
          </Button>
          {item.isGhosted ? (
            <ArchiveApplicationButton
              id={item.id}
              company={item.company}
              size="sm"
            />
          ) : null}
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {error}
        </p>
      ) : null}

      {expanded ? (
        <div
          id={`draft-panel-${item.id}`}
          className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-3.5 animate-in fade-in slide-in-from-top-1 duration-200"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">
              Auto-generated follow-up email (personalized from your Profile)
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={handleCopy}
              >
                {copied ? (
                  <>
                    <Check className="size-3" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="size-3" />
                    Copy email
                  </>
                )}
              </Button>
              <a
                href={mailtoHref}
                className={buttonVariants({ variant: "outline", size: "xs" })}
              >
                <Send className="size-3" />
                Open in Mail
              </a>
              {!compact ? (
                <Link
                  href={`/applications/${item.id}`}
                  className={buttonVariants({ variant: "ghost", size: "xs" })}
                >
                  Details
                  <ExternalLink className="size-3" />
                </Link>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={`subject-${item.id}`}
              className="text-xs font-medium text-muted-foreground"
            >
              Subject
            </label>
            <Input
              id={`subject-${item.id}`}
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              className="bg-background text-sm"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={`body-${item.id}`}
              className="text-xs font-medium text-muted-foreground"
            >
              Message
            </label>
            <Textarea
              id={`body-${item.id}`}
              rows={7}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              className="bg-background font-sans text-sm leading-relaxed"
            />
          </div>

          <form
            action={handleDateSave}
            className="flex flex-col gap-2 border-t pt-2.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <label
              htmlFor={`followup-${item.id}`}
              className="text-xs text-muted-foreground"
            >
              Custom check-in date
            </label>
            <div className="flex items-center gap-1.5">
              <Input
                id={`followup-${item.id}`}
                name="followUpAt"
                type="date"
                value={followUpDate}
                onChange={(event) => setFollowUpDate(event.target.value)}
                className="h-7 min-w-0 flex-1 bg-background text-xs sm:w-40 sm:flex-initial"
              />
              <Button
                type="submit"
                variant="outline"
                size="xs"
                disabled={isPending}
              >
                Save date
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </article>
  );
}
