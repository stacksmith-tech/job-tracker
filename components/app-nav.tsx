"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BellRing,
  ChevronDown,
  Compass,
  FileText,
  Kanban,
  List,
  LogOut,
  Moon,
  Plus,
  Sun,
  User,
  X,
} from "lucide-react";
import { signOutAction } from "@/app/actions/auth";
import { updateUserThemeAction } from "@/app/actions/theme";
import { buttonVariants } from "@/components/ui/button";
import type { UserTheme } from "@/lib/session";
import { cn } from "@/lib/utils";

type NavUser = {
  name: string | null;
  email: string;
  initials: string;
  theme: UserTheme;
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
  const [desktopMenuOpen, setDesktopMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<UserTheme>(user.theme);
  const [savingTheme, startThemeTransition] = useTransition();
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Keep DOM class in sync with the signed-in user's saved theme preference.
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  // Close desktop profile dropdown on outside click or Escape.
  useEffect(() => {
    if (!desktopMenuOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setDesktopMenuOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setDesktopMenuOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [desktopMenuOpen]);

  function handleToggleTheme() {
    const next: UserTheme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    startThemeTransition(async () => {
      try {
        await updateUserThemeAction(next);
      } catch {
        // Revert if save fails
        setTheme(theme);
        document.documentElement.classList.toggle("dark", theme === "dark");
      }
    });
  }

  const isDark = theme === "dark";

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

          {/* Desktop primary tabs */}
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
          </nav>

          {/* Desktop right controls: Add application + Profile dropdown */}
          <div className="hidden items-center gap-2 lg:flex">
            <Link
              href="/applications/new"
              className={buttonVariants({ size: "sm" })}
            >
              <Plus className="size-3.5" />
              Add application
            </Link>

            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setDesktopMenuOpen((prev) => !prev)}
                aria-expanded={desktopMenuOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-2 rounded-full border bg-muted/40 py-1 pr-2.5 pl-1 text-xs transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex size-6 items-center justify-center rounded-full bg-primary text-[11px] font-medium text-primary-foreground">
                  {user.initials}
                </span>
                <span className="max-w-[8.5rem] truncate font-medium">
                  {user.name?.trim() || user.email}
                </span>
                <ChevronDown
                  className={cn(
                    "size-3.5 text-muted-foreground transition-transform",
                    desktopMenuOpen && "rotate-180"
                  )}
                />
              </button>

              {desktopMenuOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 origin-top-right rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg ring-1 ring-foreground/5 animate-in fade-in zoom-in-95 duration-150"
                >
                  <div className="border-b px-2.5 py-2">
                    <p className="truncate text-sm font-medium">
                      {user.name?.trim() || user.email}
                    </p>
                    {user.name?.trim() ? (
                      <p className="truncate text-xs text-muted-foreground">
                        {user.email}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-0.5 py-1">
                    <Link
                      href="/settings/resume"
                      role="menuitem"
                      onClick={() => setDesktopMenuOpen(false)}
                      className={cn(
                        "flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors hover:bg-muted",
                        isActive(pathname, "/settings/resume", false) &&
                          "bg-muted font-medium"
                      )}
                    >
                      <FileText className="size-4 text-muted-foreground" />
                      <span>Resume</span>
                    </Link>

                    <Link
                      href="/settings/profile"
                      role="menuitem"
                      onClick={() => setDesktopMenuOpen(false)}
                      className={cn(
                        "flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors hover:bg-muted",
                        isActive(pathname, "/settings/profile", false) &&
                          "bg-muted font-medium"
                      )}
                    >
                      <User className="size-4 text-muted-foreground" />
                      <span>Profile &amp; Settings</span>
                    </Link>

                    <button
                      type="button"
                      role="menuitem"
                      disabled={savingTheme}
                      onClick={handleToggleTheme}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted disabled:opacity-60"
                    >
                      <span className="flex items-center gap-2">
                        {isDark ? (
                          <Sun className="size-4 text-muted-foreground" />
                        ) : (
                          <Moon className="size-4 text-muted-foreground" />
                        )}
                        <span>Dark mode</span>
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[11px] font-medium",
                          isDark
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground"
                        )}
                      >
                        {isDark ? "On" : "Off"}
                      </span>
                    </button>
                  </div>

                  <div className="border-t pt-1">
                    <form action={signOutAction}>
                      <button
                        type="submit"
                        role="menuitem"
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      >
                        <LogOut className="size-4" />
                        <span>Sign out</span>
                      </button>
                    </form>
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          {/* Mobile & tablet compact top controls */}
          <div className="flex items-center gap-1.5 lg:hidden">
            <Link
              href="/applications/new"
              className={buttonVariants({ size: "sm" })}
            >
              <Plus className="size-3.5" />
              <span>Add</span>
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? "Close profile menu" : "Open profile menu"}
              className="inline-flex items-center gap-1.5 rounded-full border bg-muted/40 py-1 pr-2 pl-1 text-xs font-medium"
            >
              <span className="flex size-6 items-center justify-center rounded-full bg-primary text-[11px] font-medium text-primary-foreground">
                {user.initials}
              </span>
              {mobileMenuOpen ? (
                <X className="size-3.5 text-muted-foreground" />
              ) : (
                <ChevronDown className="size-3.5 text-muted-foreground" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile & tablet profile dropdown drawer */}
        {mobileMenuOpen ? (
          <div className="border-t bg-background px-4 py-3 animate-in fade-in slide-in-from-top-1 duration-150 lg:hidden">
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
                  onClick={() => setMobileMenuOpen(false)}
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
                  onClick={() => setMobileMenuOpen(false)}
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
                  Profile &amp; Settings
                </Link>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingTheme}
                  onClick={handleToggleTheme}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "flex-1 justify-between"
                  )}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {isDark ? (
                      <Sun className="size-3.5" />
                    ) : (
                      <Moon className="size-3.5" />
                    )}
                    Dark mode
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {isDark ? "On" : "Off"}
                  </span>
                </button>
                <form action={signOutAction}>
                  <button
                    type="submit"
                    className={buttonVariants({ variant: "ghost", size: "sm" })}
                  >
                    <LogOut className="size-3.5" />
                    Sign out
                  </button>
                </form>
              </div>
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
                onClick={() => setMobileMenuOpen(false)}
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
