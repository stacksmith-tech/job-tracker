import { cn } from "@/lib/utils";

const PALETTE = [
  "bg-emerald-500/15 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300",
  "bg-sky-500/15 text-sky-700 ring-sky-500/25 dark:text-sky-300",
  "bg-indigo-500/15 text-indigo-700 ring-indigo-500/25 dark:text-indigo-300",
  "bg-violet-500/15 text-violet-700 ring-violet-500/25 dark:text-violet-300",
  "bg-amber-500/15 text-amber-800 ring-amber-500/25 dark:text-amber-300",
  "bg-rose-500/15 text-rose-700 ring-rose-500/25 dark:text-rose-300",
  "bg-teal-500/15 text-teal-700 ring-teal-500/25 dark:text-teal-300",
  "bg-cyan-500/15 text-cyan-700 ring-cyan-500/25 dark:text-cyan-300",
] as const;

function hashCompany(name: string): number {
  let hash = 0;
  const clean = name.trim().toLowerCase();
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function companyInitials(name: string): string {
  const words = name
    .trim()
    .split(/[\s\-_/.,]+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
  }
  return (name.trim().slice(0, 2) || "?").toUpperCase();
}

export function CompanyAvatar({
  company,
  size = "md",
  className,
}: {
  company: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const colorClass = PALETTE[hashCompany(company) % PALETTE.length];
  const sizeClass =
    size === "sm"
      ? "size-6 rounded-md text-[10px]"
      : size === "lg"
        ? "size-10 rounded-xl text-sm"
        : "size-8 rounded-lg text-xs";

  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center font-semibold tracking-tight ring-1 ring-inset select-none",
        colorClass,
        sizeClass,
        className
      )}
    >
      {companyInitials(company)}
    </span>
  );
}
