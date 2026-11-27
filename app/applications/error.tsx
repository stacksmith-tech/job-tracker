"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { DatabaseUnavailable } from "@/components/database-unavailable";
import { PageShell } from "@/components/page-shell";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

function isDatabaseError(error: Error): boolean {
  const haystack = `${error.name} ${error.message}`.toLowerCase();
  return (
    haystack.includes("prisma") ||
    haystack.includes("p1001") ||
    haystack.includes("p1002") ||
    haystack.includes("p1003") ||
    haystack.includes("p1017") ||
    haystack.includes("econnrefused") ||
    haystack.includes("enotfound") ||
    haystack.includes("etimedout") ||
    haystack.includes("can't reach database") ||
    haystack.includes("database") ||
    haystack.includes("postgres")
  );
}

export default function ApplicationsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  if (isDatabaseError(error)) {
    return (
      <div className="flex flex-col gap-2">
        <DatabaseUnavailable />
        <div className="mx-auto w-full max-w-2xl px-4 sm:px-6">
          <Button type="button" variant="outline" size="sm" onClick={() => reset()}>
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Try again
          </Button>
        </div>
      </div>
    );
  }

  return (
    <PageShell width="narrow">
      <Card>
        <CardHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-xl border border-destructive/25 bg-destructive/10 text-destructive">
            <AlertTriangle className="size-5" aria-hidden="true" />
          </div>
          <CardTitle>Something went wrong</CardTitle>
          <CardDescription>
            We hit an unexpected error while loading this page. Try again, or
            head back to your applications list.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          <Button type="button" onClick={() => reset()}>
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Try again
          </Button>
          <Link
            href="/applications"
            className={buttonVariants({ variant: "outline" })}
          >
            Back to applications
          </Link>
        </CardContent>
      </Card>
    </PageShell>
  );
}
