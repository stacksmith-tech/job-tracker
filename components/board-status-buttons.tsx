import type { ApplicationStatus } from "@prisma/client";
import { updateApplicationStatus } from "@/app/actions/applications";
import { SubmitButton } from "@/components/submit-button";
import { boardMoveLabel, boardMoveTargets } from "@/lib/application-status";

export function BoardStatusButtons({
  id,
  status,
}: {
  id: string;
  status: ApplicationStatus;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {boardMoveTargets(status).map((target) => (
        <form
          key={target}
          action={updateApplicationStatus.bind(null, id, target)}
        >
          <SubmitButton
            variant="outline"
            size="xs"
            pendingLabel="Moving…"
          >
            {boardMoveLabel(status, target)}
          </SubmitButton>
        </form>
      ))}
    </div>
  );
}
