import type { ReactNode } from "react";
import Link from "next/link";
import { Briefcase, FileSpreadsheet, FileText, Kanban } from "lucide-react";

const SAMPLE_PIPELINE = [
  {
    company: "Northwind Labs",
    role: "Senior Frontend Engineer",
    stage: "Offer",
    dotClass: "bg-emerald-400",
    pillClass: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/25",
  },
  {
    company: "Linear Systems",
    role: "Full Stack Engineer",
    stage: "Interview",
    dotClass: "bg-amber-400",
    pillClass: "bg-amber-500/15 text-amber-200 ring-amber-400/25",
  },
  {
    company: "Helios Cloud",
    role: "Product Engineer",
    stage: "Applied",
    dotClass: "bg-sky-400",
    pillClass: "bg-sky-500/15 text-sky-200 ring-sky-400/25",
  },
];

export function AuthShell({
  title,
  description,
  footerPrompt,
  footerLinkLabel,
  footerLinkHref,
  children,
}: {
  title: string;
  description: string;
  footerPrompt: string;
  footerLinkLabel: string;
  footerLinkHref: string;
  children: ReactNode;
}) {
  return (
    <div className="grid flex-1 lg:grid-cols-2">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-primary p-10 text-primary-foreground lg:flex xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "radial-gradient(currentColor 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-primary-foreground/10 blur-3xl"
        />

        <div className="relative flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-lg bg-primary-foreground/12 ring-1 ring-primary-foreground/20">
            <Briefcase className="size-4" />
          </span>
          <span className="text-sm font-semibold tracking-tight">
            Job Tracker
          </span>
        </div>

        <div className="relative my-10 flex max-w-md flex-col gap-8">
          <div className="flex flex-col gap-3">
            <h1 className="text-3xl font-semibold tracking-tight text-balance xl:text-4xl">
              Your job search, organized from wishlist to offer.
            </h1>
            <p className="text-sm leading-relaxed text-primary-foreground/75">
              Keep every role, interview note, and resume version in one calm
              workspace — scoped strictly to your account.
            </p>
          </div>

          <div className="rounded-xl border border-primary-foreground/15 bg-primary-foreground/[0.04] p-4 backdrop-blur-sm">
            <div className="mb-3 flex items-center justify-between text-xs text-primary-foreground/60">
              <span className="font-medium text-primary-foreground/85">
                Active pipeline
              </span>
              <span>3 roles tracked</span>
            </div>
            <div className="flex flex-col gap-2">
              {SAMPLE_PIPELINE.map((item) => (
                <div
                  key={item.company}
                  className="flex items-center justify-between gap-3 rounded-lg border border-primary-foreground/10 bg-primary-foreground/[0.04] px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-primary-foreground">
                      {item.company}
                    </p>
                    <p className="truncate text-xs text-primary-foreground/65">
                      {item.role}
                    </p>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${item.pillClass}`}
                  >
                    <span className={`size-1.5 rounded-full ${item.dotClass}`} />
                    {item.stage}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="relative grid gap-3 text-xs text-primary-foreground/75 sm:grid-cols-3">
          <div className="flex items-center gap-2">
            <Kanban className="size-4 shrink-0 text-primary-foreground/90" />
            <span>List &amp; Kanban board</span>
          </div>
          <div className="flex items-center gap-2">
            <FileText className="size-4 shrink-0 text-primary-foreground/90" />
            <span>Local resume parsing</span>
          </div>
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="size-4 shrink-0 text-primary-foreground/90" />
            <span>Full CSV round-trip</span>
          </div>
        </div>
      </aside>

      <main className="flex flex-1 flex-col items-center justify-center bg-background p-6 sm:p-10">
        <div className="flex w-full max-w-sm flex-col gap-6">
          <div className="flex items-center gap-2 lg:hidden">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Briefcase className="size-4" />
            </span>
            <span className="text-sm font-semibold tracking-tight">
              Job Tracker
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>

          <div className="rounded-xl border bg-card p-6 shadow-xs">
            {children}
          </div>

          <p className="text-center text-sm text-muted-foreground">
            {footerPrompt}{" "}
            <Link
              href={footerLinkHref}
              className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
            >
              {footerLinkLabel}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
