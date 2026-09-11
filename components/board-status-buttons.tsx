import type { ApplicationStatus } from "@prisma/client";
import { updateApplicationStatus } from "@/app/actions/applications";
import { SubmitButton } from "@/components/submit-button";
import { APPLICATION_STATUSES, statusLabel } from "@/lib/application-status";

const PIPELINE: ApplicationStatus[] = [
  "WISHLIST",
  "APPLIED",
  "INTERVIEW",
  "OFFER",
];

export function BoardStatusButtons({
  id,
  status,
}: {
  id: string;
  status: ApplicationStatus;
}) {
  const index = PIPELINE.indexOf(status);
  const previous = index > 0 ? PIPELINE[index - 1] : undefined;
  const next =
    index >= 0 && index < PIPELINE.length - 1 ? PIPELINE[index + 1] : undefined;

  const extras: ApplicationStatus[] =
    status === "REJECTED" ? [...PIPELINE] : ["REJECTED"];

  const targets = [previous, next, ...extras].filter(
    (item): item is ApplicationStatus => Boolean(item) && item !== status
  );

  const uniqueTargets = APPLICATION_STATUSES.filter((item) =>
    targets.includes(item)
  );

  return (
    <div className="flex flex-wrap gap-1">
      {uniqueTargets.map((target) => {
        const label =
          target === "REJECTED"
            ? "Reject"
            : index >= 0 && PIPELINE.indexOf(target) < index
              ? `← ${statusLabel(target)}`
              : `→ ${statusLabel(target)}`;

        return (
          <form
            key={target}
            action={updateApplicationStatus.bind(null, id, target)}
          >
            <SubmitButton
              variant="outline"
              size="xs"
              pendingLabel="Moving…"
            >
              {label}
            </SubmitButton>
          </form>
        );
      })}
    </div>
  );
}
