import type { ApplicationStatus } from "@prisma/client";

export const APPLICATION_STATUSES = [
  "WISHLIST",
  "APPLIED",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
] as const satisfies readonly ApplicationStatus[];

export function isApplicationStatus(
  value: string
): value is ApplicationStatus {
  return (APPLICATION_STATUSES as readonly string[]).includes(value);
}

export function parseApplicationStatus(
  value: string
): ApplicationStatus | undefined {
  const compact = value.trim().toUpperCase().replace(/[^A-Z]/g, "");
  if (!compact) return undefined;
  if (compact === "REJECT") return "REJECTED";
  if (isApplicationStatus(compact)) return compact;
  return undefined;
}

/** Statuses that mean the user already sent an application. */
export function statusImpliesApplied(status: ApplicationStatus) {
  return (
    status === "APPLIED" || status === "INTERVIEW" || status === "OFFER"
  );
}

export function resolveAppliedAt(
  status: ApplicationStatus,
  incoming: Date | null,
  existing?: Date | null
) {
  if (incoming) return incoming;
  if (existing) return existing;
  if (statusImpliesApplied(status)) return new Date();
  return null;
}

export function statusLabel(status: ApplicationStatus) {
  return status.charAt(0) + status.slice(1).toLowerCase();
}

const PIPELINE: ApplicationStatus[] = [
  "WISHLIST",
  "APPLIED",
  "INTERVIEW",
  "OFFER",
];

export function boardMoveTargets(status: ApplicationStatus) {
  const index = PIPELINE.indexOf(status);
  const previous = index > 0 ? PIPELINE[index - 1] : undefined;
  const next =
    index >= 0 && index < PIPELINE.length - 1 ? PIPELINE[index + 1] : undefined;
  const extras: ApplicationStatus[] =
    status === "REJECTED" ? [...PIPELINE] : ["REJECTED"];
  const targets = [previous, next, ...extras].filter(
    (item): item is ApplicationStatus => Boolean(item) && item !== status
  );
  return APPLICATION_STATUSES.filter((item) => targets.includes(item));
}

/** Arrow matches board column order: Wishlist left, Rejected right. */
export function boardMoveLabel(
  from: ApplicationStatus,
  to: ApplicationStatus
) {
  const fromIdx = APPLICATION_STATUSES.indexOf(from);
  const toIdx = APPLICATION_STATUSES.indexOf(to);
  const name =
    to === "REJECTED" && from !== "REJECTED" ? "Reject" : statusLabel(to);
  return toIdx < fromIdx ? `← ${name}` : `→ ${name}`;
}

export function statusVariant(
  status: ApplicationStatus
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "APPLIED":
      return "secondary";
    case "REJECTED":
      return "destructive";
    case "WISHLIST":
    case "INTERVIEW":
    case "OFFER":
    default:
      return "outline";
  }
}

export function statusBadgeClass(status: ApplicationStatus) {
  switch (status) {
    case "INTERVIEW":
      return "border-transparent bg-sky-700 text-white";
    case "OFFER":
      return "border-transparent bg-emerald-700 text-white";
    default:
      return "";
  }
}

export function formatApplicationDate(
  appliedAt: Date | null,
  createdAt: Date
) {
  return (appliedAt ?? createdAt).toLocaleDateString();
}

export function toDateInputValue(date: Date | null) {
  if (!date) return "";
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
