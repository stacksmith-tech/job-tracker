import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  BellRing,
  Briefcase,
  Compass,
  Kanban,
  Sparkles,
  Wand2,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUserId } from "@/lib/current-user";

export const dynamic = "force-dynamic";

const PREVIEW_ROWS = [
  {
    initials: "NL",
    avatarClass: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/25",
    company: "Northwind Labs",
    role: "Senior Frontend Engineer",
    meta: "Offer received · 2 notes",
    stage: "Offer",
    dotClass: "bg-emerald-400",
    pillClass: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/25",
  },
  {
    initials: "LS",
    avatarClass: "bg-sky-500/15 text-sky-300 ring-sky-400/25",
    company: "Linear Systems",
    role: "Full Stack Engineer",
    meta: "Follow-up draft ready · Due tomorrow",
    stage: "Interview",
    dotClass: "bg-sky-400",
    pillClass: "bg-sky-500/15 text-sky-200 ring-sky-400/25",
  },
  {
    initials: "ST",
    avatarClass: "bg-indigo-500/15 text-indigo-300 ring-indigo-400/25",
    company: "Stripe",
    role: "Product Engineer",
    meta: "86% resume match · Check-in in 5d",
    stage: "Applied",
    dotClass: "bg-amber-400",
    pillClass: "bg-amber-500/15 text-amber-200 ring-amber-400/25",
  },
  {
    initials: "FG",
    avatarClass: "bg-violet-500/15 text-violet-300 ring-violet-400/25",
    company: "Figma",
    role: "Design Systems Engineer",
    meta: "Watched company board · Remote",
    stage: "Wishlist",
    dotClass: "bg-zinc-400",
    pillClass: "bg-white/10 text-zinc-200 ring-white/15",
  },
];

const FEATURES = [
  {
    icon: Kanban,
    title: "Drag-and-drop Kanban & drawer",
    description:
      "Move roles across Wishlist, Applied, Interview, Offer, and Rejected with instant slide-over notes and stage controls.",
  },
  {
    icon: BellRing,
    title: "Follow-Up Radar & drafts",
    description:
      "Auto-schedules 7-day and 3-day check-ins, flags ghosted roles at 14+ days, and builds personalized follow-up emails.",
  },
  {
    icon: Compass,
    title: "Live Discover & Watchlists",
    description:
      "Pulls roles from Remotive, Arbeitnow, and your watched Greenhouse, Lever, and Ashby boards ranked by your skills.",
  },
  {
    icon: Wand2,
    title: "URL Auto-Import & Chrome Autofill",
    description:
      "Parse your PDF/DOCX resume locally without paid AI, paste any job URL to auto-fill, or autofill forms from Chrome.",
  },
];

export default async function HomePage() {
  const userId = await getCurrentUserId();
  if (userId) {
    redirect("/applications");
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Briefcase className="size-4" />
            </span>
            <span className="text-sm font-semibold tracking-tight">
              Job Tracker
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link
              href="/sign-in"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              Sign in
            </Link>
            <Link href="/sign-up" className={buttonVariants({ size: "sm" })}>
              Get started
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-16 px-4 py-12 sm:px-6 sm:py-20">
        <section className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col gap-6 lg:col-span-6">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full border bg-muted/50 px-3 py-1 text-xs font-medium text-muted-foreground">
              <Sparkles className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              Private, fast, and zero paid AI required
            </span>

            <div className="flex flex-col gap-3">
              <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
                Your job search, organized from wishlist to offer.
              </h1>
              <p className="max-w-lg text-base leading-relaxed text-muted-foreground">
                Track every application on a drag-and-drop board, catch stale
                leads with Follow-Up Radar, discover skill-matched roles, and
                autofill forms with the companion Chrome extension.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/sign-up"
                className={`${buttonVariants({ size: "lg" })} h-10 px-5`}
              >
                Create free account
                <ArrowRight className="size-4" />
              </Link>
              <Link
                href="/sign-in"
                className={`${buttonVariants({ variant: "outline", size: "lg" })} h-10 px-5`}
              >
                Sign in
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative overflow-hidden rounded-2xl border border-white/12 bg-[#171717] p-5 text-zinc-50 shadow-2xl sm:p-6">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-[0.07]"
                style={{
                  backgroundImage:
                    "radial-gradient(currentColor 1px, transparent 1px)",
                  backgroundSize: "22px 22px",
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-20 -right-20 h-64 w-64 rounded-full bg-white/10 blur-3xl"
              />

              <div className="relative flex flex-col gap-4">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span className="font-medium text-zinc-200">
                    Active pipeline
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-200 ring-1 ring-amber-400/25">
                    1 follow-up due
                  </span>
                </div>

                <div className="flex flex-col gap-2.5">
                  {PREVIEW_ROWS.map((item) => (
                    <div
                      key={item.company}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3 transition-colors hover:bg-white/[0.06]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold ring-1 ring-inset ${item.avatarClass}`}
                        >
                          {item.initials}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-zinc-50">
                            {item.company}
                          </p>
                          <p className="truncate text-xs text-zinc-400">
                            {item.role} · {item.meta}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${item.pillClass}`}
                      >
                        <span
                          className={`size-1.5 rounded-full ${item.dotClass}`}
                        />
                        {item.stage}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <div
                key={feature.title}
                className="flex flex-col gap-2.5 rounded-2xl border bg-card p-5 shadow-xs transition-all hover:border-foreground/20 hover:shadow-sm"
              >
                <span className="flex size-9 items-center justify-center rounded-lg border bg-muted/50 text-foreground">
                  <Icon className="size-4" />
                </span>
                <h2 className="text-sm font-semibold tracking-tight">
                  {feature.title}
                </h2>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {feature.description}
                </p>
              </div>
            );
          })}
        </section>
      </main>

      <footer className="border-t py-6">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 text-xs text-muted-foreground sm:px-6">
          <span>Job Tracker — Track roles, follow-ups, and resumes.</span>
          <Link
            href="/sign-up"
            className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
          >
            Create your free account
          </Link>
        </div>
      </footer>
    </div>
  );
}
