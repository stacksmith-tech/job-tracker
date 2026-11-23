"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BellRing,
  Compass,
  FileText,
  Kanban,
  List,
  LogOut,
  Menu,
  Plus,
  User,
  X,
} from "lucide-react";
import { signOutAction } from "@/app/actions/auth";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type NavUser = {
  name: string | null;
  email: string;
  initials: string;
};

const PRIMARY_TABS = [
  { href: "/applications", label: "List", icon: List, exact: true },
  { href: "/applications/board", label: "Board", icon: Kanban, exact: false },
  { href: "/applications/radar", label: "Radar", icon: BellRing, exact: false },
  {
    href: "/applications/discover",
    label: "Discover",
    icon: Compass,
    exact: false,
  },
] as const;

function isActive(pathname: string, href: string, exact: boolean) {
  if (exact) {
    return pathname === href;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppNav({
  user,
  radarCount,
}: {
  user: NavUser;
  radarCount: number;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
          <Link
            href="/applications"
            className="shrink-0 text-sm font-semibold tracking-tight"
          >
            Job Tracker
          </Link>

          {/* Desktop navigation */}
          <nav className="hidden items-center gap-1 lg:flex">
            {PRIMARY_TABS.map((tab) => {
              const active = isActive(pathname, tab.href, tab.exact);
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  className={cn(
                    buttonVariants({
                      variant: active ? "secondary" : "ghost",
                      size: "sm",
                    }),
                    active && "font-semibold"
                  )}
                >
                  <span>{tab.label}</span>
                  {tab.href === "/applications/radar" && radarCount > 0 ? (
                    <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold text-white">
                      {radarCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
            <Link
              href="/settings/resume"
              className={cn(
                buttonVariants({
                  variant: isActive(pathname, "/settings/resume", false)
                    ? "secondary"
                    : "ghost",
                  size: "sm",
                })
              )}
            >
              Resume
            </Link>
            <Link
              href="/settings/profile"
              className={cn(
                buttonVariants({
                  variant: isActive(pathname, "/settings/profile", false)
                    ? "secondary"
                    : "ghost",
                  size: "sm",
                })
              )}
            >
              Profile
            </Link>

            <Link
              href="/applications/new"
              className={cn(buttonVariants({ size: "sm" }), "ml-1")}
            >
              <Plus className="size-3.5" />
              Add application
            </Link>

            <div
              className="ml-1.5 flex items-center gap-2 rounded-full border bg-muted/40 py-1 pr-2.5 pl-1 text-xs"
              title={user.email}
            >
              <span className="flex size-6 items-center justify-center rounded-full bg-primary text-[11px] font-medium text-primary-foreground">
                {user.initials}
              </span>
              <span className="max-w-[8rem] truncate font-medium">
                {user.name?.trim() || user.email}
              </span>
            </div>

            <ThemeToggle />

            <form action={signOutAction}>
              <button
                type="submit"
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                Sign out
              </button>
            </form>
          </nav>

          {/* Mobile & tablet compact top controls */}
          <div className="flex items-center gap-1.5 lg:hidden">
            <ThemeToggle />
            <Link
              href="/applications/new"
              className={buttonVariants({ size: "sm" })}
            >
              <Plus className="size-3.5" />
              <span>Add</span>
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              className={buttonVariants({ variant: "outline", size: "icon-sm" })}
            >
              {menuOpen ? <X className="size-4" /> : <Menu className="size-4" />}
            </button>
          </div>
        </div>

        {/* Mobile & tablet slide-down account/settings menu */}
        {menuOpen ? (
          <div className="border-t bg-background px-4 py-3 lg:hidden">
            <div className="mx-auto flex max-w-6xl flex-col gap-2">
              <div className="flex items-center gap-2.5 rounded-lg border bg-muted/40 px-3 py-2">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground">
                  {user.initials}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {user.name?.trim() || user.email}
                  </p>
                  {user.name?.trim() ? (
                    <p className="truncate text-xs text-muted-foreground">
                      {user.email}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Link
                  href="/settings/resume"
                  onClick={() => setMenuOpen(false)}
                  className={cn(
                    buttonVariants({
                      variant: isActive(pathname, "/settings/resume", false)
                        ? "secondary"
                        : "outline",
                      size: "sm",
                    }),
                    "justify-start"
                  )}
                >
                  <FileText className="size-3.5" />
                  Resume
                </Link>
                <Link
                  href="/settings/profile"
                  onClick={() => setMenuOpen(false)}
                  className={cn(
                    buttonVariants({
                      variant: isActive(pathname, "/settings/profile", false)
                        ? "secondary"
                        : "outline",
                      size: "sm",
                    }),
                    "justify-start"
                  )}
                >
                  <User className="size-3.5" />
                  Profile &amp; Extension
                </Link>
              </div>

              <form action={signOutAction}>
                <button
                  type="submit"
                  className={cn(
                    buttonVariants({ variant: "ghost", size: "sm" }),
                    "w-full justify-start text-muted-foreground"
                  )}
                >
                  <LogOut className="size-3.5" />
                  Sign out
                </button>
              </form>
            </div>
          </div>
        ) : null}
      </header>

      {/* Mobile & tablet bottom tab bar */}
      <nav
        aria-label="Primary navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85 lg:hidden"
      >
        <div className="mx-auto grid max-w-xl grid-cols-4 px-1 py-1.5">
          {PRIMARY_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = isActive(pathname, tab.href, tab.exact);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                onClick={() => setMenuOpen(false)}
                className={cn(
                  "relative flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[11px] font-medium transition-colors",
                  active
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span className="relative">
                  <Icon className="size-4" />
                  {tab.href === "/applications/radar" && radarCount > 0 ? (
                    <span className="absolute -top-1.5 -right-2.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold text-white">
                      {radarCount}
                    </span>
                  ) : null}
                </span>
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
