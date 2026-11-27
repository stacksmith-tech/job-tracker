import type { ApplicationStatus, WorkMode } from "@prisma/client";
import {
  APPLICATION_STATUSES,
  statusLabel,
} from "@/lib/application-status";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import Link from "next/link";

export function ApplicationFilters({
  q,
  status,
  workMode,
  archived = false,
}: {
  q: string;
  status?: ApplicationStatus;
  workMode?: WorkMode;
  archived?: boolean;
}) {
  const hasFilters = Boolean(q || status || workMode);

  return (
    <form
      method="get"
      action="/applications"
      className="flex flex-col gap-2.5 rounded-lg border p-2.5 sm:flex-row sm:flex-wrap sm:items-end sm:gap-3 sm:p-3"
    >
      {archived ? <input type="hidden" name="archived" value="1" /> : null}
      {workMode ? (
        <input type="hidden" name="workMode" value={workMode} />
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:min-w-48 sm:gap-2">
        <Label htmlFor="q">Search</Label>
        <Input
          id="q"
          name="q"
          key={q}
          defaultValue={q}
          placeholder="Company, role, or note"
        />
      </div>

      <div className="flex w-full flex-col gap-2 sm:w-48">
        <Label htmlFor="status">Status</Label>
        <Select name="status" defaultValue={status ?? "ALL"} key={status ?? "ALL"}>
          <SelectTrigger id="status" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All statuses</SelectItem>
            {APPLICATION_STATUSES.map((item) => (
              <SelectItem key={item} value={item}>
                {statusLabel(item)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center gap-2">
        <Button type="submit">Apply</Button>
        {hasFilters ? (
          <Link
            href={archived ? "/applications?archived=1" : "/applications"}
            className={buttonVariants({ variant: "outline" })}
          >
            Clear
          </Link>
        ) : null}
      </div>
    </form>
  );
}
