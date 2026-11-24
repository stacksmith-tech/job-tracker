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
      <body className="flex min-h-full flex-col bg-background text-foreground">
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
