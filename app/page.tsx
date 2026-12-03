import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  BellRing,
  Briefcase,
  Compass,
  FileText,
  Kanban,
  Sparkles,
  Wand2,
} from "lucide-react";
import { LandingShowcase } from "@/components/landing-showcase";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUserId } from "@/lib/current-user";

export const dynamic = "force-dynamic";

const FEATURES = [
  {
    icon: Kanban,
    accent: "text-indigo-600 bg-indigo-500/10 border-indigo-500/20 dark:text-indigo-300",
    title: "Kanban, List & Interview Calendar",
    description:
      "Track Wishlist through Offer with structured Salary, Location, and Work Mode, slide-over notes, and 1-click .ics interview invites.",
  },
  {
    icon: BarChart3,
    accent: "text-violet-600 bg-violet-500/10 border-violet-500/20 dark:text-violet-300",
    title: "Pipeline Analytics",
    description:
      "See your conversion funnel, 8-week velocity, ghost rate, work-mode breakdown, and interview rates by resume version.",
  },
  {
    icon: BellRing,
    accent: "text-amber-600 bg-amber-500/10 border-amber-500/20 dark:text-amber-300",
    title: "Follow-Up Radar & Weekly Digest",
    description:
      "Surfaces upcoming interviews and 14+ day stale roles, drafts tailored check-in emails, and sends an opt-in Monday email digest.",
  },
  {
    icon: FileText,
    accent: "text-rose-600 bg-rose-500/10 border-rose-500/20 dark:text-rose-300",
    title: "Multi-Resume Versions",
    description:
      "Upload tailored PDF/DOCX resumes, set a default, parse contact details & skills locally without paid AI, and attach versions per role.",
  },
  {
    icon: Compass,
    accent: "text-emerald-600 bg-emerald-500/10 border-emerald-500/20 dark:text-emerald-300",
    title: "Live Discover & Watchlists",
    description:
      "Pulls US & remote roles from US Tech Hubs, Jobicy, Himalayas, Remotive, and your watched Greenhouse, Lever, and Ashby boards.",
  },
  {
    icon: Wand2,
    accent: "text-sky-600 bg-sky-500/10 border-sky-500/20 dark:text-sky-300",
    title: "URL Auto-Import & Chrome Extension",
    description:
      "Paste any job URL to extract structured fields, or use the Chrome extension for live match scores, multi-resume switching, and autofill.",
  },
];

export default async function HomePage() {
  const userId = await getCurrentUserId();
  if (userId) {
    redirect("/applications");
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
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

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-16 px-4 py-12 outline-none sm:px-6 sm:py-20"
      >
        <section className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col gap-6 lg:col-span-6">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full border bg-card/80 px-3 py-1 text-xs font-medium text-muted-foreground shadow-2xs backdrop-blur-xs">
              <Sparkles className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              Private, fast, and zero paid AI required
            </span>

            <div className="flex flex-col gap-3.5">
              <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
                Your job search,{" "}
                <span className="bg-gradient-to-r from-indigo-600 via-sky-600 to-emerald-600 bg-clip-text text-transparent dark:from-indigo-300 dark:via-sky-300 dark:to-emerald-300">
                  organized from wishlist to offer.
                </span>
              </h1>
              <p className="max-w-lg text-base leading-relaxed text-muted-foreground">
                Track every application with structured comp, interviews, and
                resume versions, measure conversion in Pipeline Analytics, catch
                stale leads with Follow-Up Radar, and autofill forms with the
                companion Chrome extension.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/sign-up"
                className={`${buttonVariants({ size: "lg" })} h-10 px-5 shadow-sm`}
              >
                Create free account
                <ArrowRight className="size-4" />
              </Link>
              <Link
                href="/sign-in"
                className={`${buttonVariants({ variant: "outline", size: "lg" })} h-10 bg-card/70 px-5 backdrop-blur-xs`}
              >
                Sign in
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <LandingShowcase />
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <div
                key={feature.title}
                className="flex flex-col gap-3 rounded-2xl border bg-card/85 p-5 shadow-xs backdrop-blur-xs transition-all hover:-translate-y-0.5 hover:border-foreground/20 hover:shadow-md"
              >
                <span
                  className={`flex size-9 items-center justify-center rounded-xl border ${feature.accent}`}
                >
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

      <footer className="border-t bg-card/40 py-6 backdrop-blur-xs">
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
