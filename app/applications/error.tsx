"use client";

import { DatabaseUnavailable } from "@/components/database-unavailable";

export default function ApplicationsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <DatabaseUnavailable />
      <div className="px-6">
        <button
          type="button"
          className="text-sm underline underline-offset-4"
          onClick={() => reset()}
        >
          Retry
        </button>
      </div>
    </div>
  );
}
