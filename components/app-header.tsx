import Link from "next/link";
import { signOutAction } from "@/app/actions/auth";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/current-user";
import { runDb } from "@/lib/db";
import { evaluateApplicationRadar } from "@/lib/pipeline-radar";

function userInitials(name: string | null, email: string): string {
  const source = name?.trim() || email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function AppHeaderFallback() {
  return null;
}

export async function AppHeader() {
  const user = await getCurrentUser();
  if (!user) {
    return null;
  }

  let radarCount = 0;
  const loaded = await runDb((db) =>
    db.application.findMany({
      where: {
        userId: user.id,
        archivedAt: null,
        status: { not: "REJECTED" },
      },
      select: {
        id: true,
        company: true,
        role: true,
        url: true,
        status: true,
        appliedAt: true,
        followUpAt: true,
        lastFollowedUpAt: true,
        archivedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    })
  );
  if (loaded.ok) {
    const now = new Date();
    for (const app of loaded.data) {
      const { urgency } = evaluateApplicationRadar(app, now);
      if (urgency === "overdue" || urgency === "due_soon") {
        radarCount += 1;
      }
    }
  }

  return (
    <header className="border-b bg-background">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-4 px-6">
        <Link
          href="/applications"
          className="text-sm font-semibold tracking-tight"
        >
          Job Tracker
        </Link>
        <nav className="flex items-center gap-2">
          <Link
            href="/applications"
            className={buttonVariants({ variant: "ghost" })}
          >
            List
          </Link>
          <Link
            href="/applications/board"
            className={buttonVariants({ variant: "ghost" })}
          >
            Board
          </Link>
          <Link
            href="/applications/radar"
            className={buttonVariants({ variant: "ghost" })}
          >
            <span>Radar</span>
            {radarCount > 0 ? (
              <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1.5 text-[11px] font-semibold text-white">
                {radarCount}
              </span>
            ) : null}
          </Link>
          <Link
            href="/applications/discover"
            className={buttonVariants({ variant: "ghost" })}
          >
            Discover
          </Link>
          <Link
            href="/settings/resume"
            className={buttonVariants({ variant: "ghost" })}
          >
            Resume
          </Link>
          <Link
            href="/settings/profile"
            className={buttonVariants({ variant: "ghost" })}
          >
            Profile
          </Link>
          <Link href="/applications/new" className={buttonVariants()}>
            Add application
          </Link>
          <div
            className="ml-1 hidden items-center gap-2 rounded-full border bg-muted/40 py-1 pr-2.5 pl-1 text-xs sm:flex"
            title={user.email}
          >
            <span className="flex size-6 items-center justify-center rounded-full bg-primary text-[11px] font-medium text-primary-foreground">
              {userInitials(user.name, user.email)}
            </span>
            <span className="max-w-[9rem] truncate font-medium">
              {user.name?.trim() || user.email}
            </span>
          </div>
          <form action={signOutAction}>
            <button
              type="submit"
              className={buttonVariants({ variant: "ghost" })}
            >
              Sign out
            </button>
          </form>
        </nav>
      </div>
    </header>
  );
}
