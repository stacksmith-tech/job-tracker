"use client";

import { deleteApplication } from "@/app/actions/applications";
import { SubmitButton } from "@/components/submit-button";

export function DeleteApplicationButton({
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
      action={deleteApplication.bind(null, id)}
      onSubmit={(event) => {
        if (
          !window.confirm(
            `Delete the application for ${company}? This cannot be undone.`
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      <SubmitButton variant="destructive" size={size} pendingLabel="Deleting…">
        Delete
      </SubmitButton>
    </form>
  );
}
