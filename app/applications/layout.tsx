import type { ReactNode } from "react";
import { requireUserId } from "@/lib/current-user";

export default async function ApplicationsLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireUserId();
  return children;
}
