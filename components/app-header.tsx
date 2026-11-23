import { AppNav } from "@/components/app-nav";
import { getCurrentUser } from "@/lib/current-user";
import { runDb } from "@/lib/db";
import { evaluateApplicationRadar } from "@/lib/pipeline-radar";

function userInitials(name: string | null, email: string): string {
  const source = name?.trim() || email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function AppHeaderFallback() {
  return null;
}

export async function AppHeader() {
  const user = await getCurrentUser();
  if (!user) {
    return null;
  }

  let radarCount = 0;
  const loaded = await runDb((db) =>
    db.application.findMany({
      where: {
        userId: user.id,
        archivedAt: null,
        status: { not: "REJECTED" },
      },
      select: {
        id: true,
        company: true,
        role: true,
        url: true,
        status: true,
        appliedAt: true,
        followUpAt: true,
        lastFollowedUpAt: true,
        archivedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    })
  );
  if (loaded.ok) {
    const now = new Date();
    for (const app of loaded.data) {
      const { urgency } = evaluateApplicationRadar(app, now);
      if (urgency === "overdue" || urgency === "due_soon") {
        radarCount += 1;
      }
    }
  }

  return (
    <AppNav
      user={{
        name: user.name,
        email: user.email,
        initials: userInitials(user.name, user.email),
        theme: user.theme,
      }}
      radarCount={radarCount}
    />
  );
}
