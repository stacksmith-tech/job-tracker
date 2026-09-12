import Link from "next/link";
import {
  Show,
  SignInButton,
  SignOutButton,
  SignUpButton,
  UserButton,
} from "@clerk/nextjs";
import { buttonVariants } from "@/components/ui/button";

export function AppHeader() {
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
          <Show when="signed-in">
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
            <UserButton />
            <SignOutButton>
              <button
                type="button"
                className={buttonVariants({ variant: "ghost" })}
              >
                Sign out
              </button>
            </SignOutButton>
          </Show>
          <Show when="signed-out">
            <SignInButton mode="redirect">
              <button type="button" className={buttonVariants()}>
                Sign in
              </button>
            </SignInButton>
            <SignUpButton mode="redirect">
              <button
                type="button"
                className={buttonVariants({ variant: "outline" })}
              >
                Sign up
              </button>
            </SignUpButton>
          </Show>
        </nav>
      </div>
    </header>
  );
}
