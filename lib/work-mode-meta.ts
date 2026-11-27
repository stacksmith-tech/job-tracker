import type { WorkMode } from "@prisma/client";

export type WorkModeKey = WorkMode | "UNSPECIFIED";

export const WORK_MODES: readonly WorkMode[] = ["REMOTE", "HYBRID", "ONSITE"];

export type WorkModeMeta = {
  label: string;
  badgeClass: string;
  barClass: string;
  iconColorClass: string;
};

export const WORK_MODE_META: Record<WorkModeKey, WorkModeMeta> = {
  REMOTE: {
    label: "Remote",
    badgeClass:
      "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
    barClass: "bg-emerald-500 dark:bg-emerald-400",
    iconColorClass: "text-emerald-600 dark:text-emerald-400",
  },
  HYBRID: {
    label: "Hybrid",
    badgeClass:
      "border-sky-500/35 bg-sky-500/10 text-sky-800 dark:text-sky-300",
    barClass: "bg-sky-500 dark:bg-sky-400",
    iconColorClass: "text-sky-600 dark:text-sky-400",
  },
  ONSITE: {
    label: "On-site",
    badgeClass:
      "border-violet-500/35 bg-violet-500/10 text-violet-800 dark:text-violet-300",
    barClass: "bg-violet-500 dark:bg-violet-400",
    iconColorClass: "text-violet-600 dark:text-violet-400",
  },
  UNSPECIFIED: {
    label: "Unspecified",
    badgeClass:
      "border-zinc-500/30 bg-zinc-500/10 text-zinc-700 dark:text-zinc-300",
    barClass: "bg-zinc-400 dark:bg-zinc-500",
    iconColorClass: "text-muted-foreground",
  },
};

export function workModeLabel(mode: WorkModeKey): string {
  return WORK_MODE_META[mode].label;
}

export function workModeBadgeClass(mode: WorkModeKey): string {
  return WORK_MODE_META[mode].badgeClass;
}
