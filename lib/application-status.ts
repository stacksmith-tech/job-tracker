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
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
