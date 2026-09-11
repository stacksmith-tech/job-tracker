"use client";

import { buttonVariants } from "@/components/ui/button";

export function ExportCsvButton() {
  return (
    // File download — <Link> would client-navigate instead of saving the CSV.
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a
      href="/applications/export"
      className={buttonVariants({ variant: "outline" })}
      onClick={(event) => {
        event.currentTarget.href = `/applications/export?t=${Date.now()}`;
      }}
    >
      Export CSV
    </a>
  );
}
