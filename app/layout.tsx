import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Geist, Geist_Mono } from "next/font/google";
import { AppHeader, AppHeaderFallback } from "@/components/app-header";
import { ToastProvider } from "@/components/toast-provider";
import { THEME_COOKIE_NAME } from "@/lib/session-token";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Job Application Tracker",
  description: "Track job applications from wishlist through offer.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const themeCookie = (await cookies()).get(THEME_COOKIE_NAME)?.value;
  const isDark = themeCookie === "dark";

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${isDark ? "dark " : ""}h-full antialiased`}
    >
      <body className="relative isolate flex min-h-full flex-col bg-background text-foreground">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        >
          <div className="app-backdrop-grid absolute inset-0" />
          <div className="absolute -top-36 left-1/2 h-[28rem] w-[56rem] -translate-x-1/2 rounded-full bg-gradient-to-tr from-sky-500/[0.08] via-emerald-500/[0.07] to-indigo-500/[0.08] blur-3xl dark:from-sky-500/[0.11] dark:via-emerald-500/[0.08] dark:to-violet-500/[0.11]" />
          <div className="absolute top-1/3 -right-32 h-80 w-80 rounded-full bg-indigo-500/[0.05] blur-3xl dark:bg-indigo-500/[0.08]" />
        </div>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:border focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-ring"
        >
          Skip to main content
        </a>
        <ToastProvider>
          <Suspense fallback={<AppHeaderFallback />}>
            <AppHeader />
          </Suspense>
          <div className="flex flex-1 flex-col">{children}</div>
        </ToastProvider>
      </body>
    </html>
  );
}
