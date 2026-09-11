import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageShell({
  children,
  width = "wide",
}: {
  children: ReactNode;
  width?: "wide" | "narrow";
}) {
  return (
    <main
      className={cn(
        "mx-auto flex w-full flex-1 flex-col gap-6 p-6",
        width === "wide" ? "max-w-5xl" : "max-w-xl"
      )}
    >
      {children}
    </main>
  );
}
