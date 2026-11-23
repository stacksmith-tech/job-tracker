"use client";

import { useState, type ReactNode } from "react";
import type { ApplicationStatus } from "@prisma/client";
import { cn } from "@/lib/utils";

export type BoardColumnSlot = {
  status: ApplicationStatus;
  label: string;
  count: number;
  column: ReactNode;
};

export function BoardColumns({ columns }: { columns: BoardColumnSlot[] }) {
  const defaultStatus =
    columns.find((col) => col.count > 0)?.status ?? "APPLIED";
  const [activeStatus, setActiveStatus] =
    useState<ApplicationStatus>(defaultStatus);

  const activeColumn =
    columns.find((col) => col.status === activeStatus) ?? columns[0];

  return (
    <>
      {/* Mobile & tablet: stage pill tabs + single full-width column (zero sideways scroll) */}
      <div className="flex flex-col gap-3 xl:hidden">
        <div
          role="tablist"
          aria-label="Application stages"
          className="flex flex-wrap gap-1.5"
        >
          {columns.map((col) => {
            const selected = col.status === activeStatus;
            return (
              <button
                key={col.status}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveStatus(col.status)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                  selected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <span>{col.label}</span>
                <span
                  className={cn(
                    "inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px]",
                    selected
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-muted text-foreground"
                  )}
                >
                  {col.count}
                </span>
              </button>
            );
          })}
        </div>

        {activeColumn ? activeColumn.column : null}
      </div>

      {/* Desktop: classic 5-column side-by-side Kanban board */}
      <div className="hidden xl:grid xl:grid-cols-5 xl:gap-4">
        {columns.map((col) => (
          <div key={col.status} className="min-w-0">
            {col.column}
          </div>
        ))}
      </div>
    </>
  );
}
