"use client";

import { restoreApplication } from "@/app/actions/applications";
import { SubmitButton } from "@/components/submit-button";

export function RestoreApplicationButton({
  id,
  size = "default",
}: {
  id: string;
  size?: "default" | "sm" | "xs";
}) {
  return (
    <form action={restoreApplication.bind(null, id)}>
      <SubmitButton variant="outline" size={size} pendingLabel="Restoring…">
        Restore
      </SubmitButton>
    </form>
  );
}
