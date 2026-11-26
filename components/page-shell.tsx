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
      id="main-content"
      tabIndex={-1}
      className={cn(
        "mx-auto flex w-full flex-1 flex-col gap-4 px-4 pt-4 pb-24 outline-none sm:gap-6 sm:px-6 sm:pt-6 lg:pb-8",
        width === "wide" ? "max-w-5xl" : "max-w-xl"
      )}
    >
      {children}
    </main>
  );
}
