"use client";

import { archiveApplication } from "@/app/actions/applications";
import { SubmitButton } from "@/components/submit-button";

export function ArchiveApplicationButton({
  id,
  company,
  size = "default",
}: {
  id: string;
  company: string;
  size?: "default" | "sm" | "xs";
}) {
  return (
    <form
      action={archiveApplication.bind(null, id)}
      onSubmit={(event) => {
        if (
          !window.confirm(
            `Archive the application for ${company}? You can restore it later.`
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      <SubmitButton variant="outline" size={size} pendingLabel="Archiving…">
        Archive
      </SubmitButton>
    </form>
  );
}
