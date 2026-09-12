import Link from "next/link";
import { ProfileForm } from "@/components/profile-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageShell } from "@/components/page-shell";
import { requireUserId } from "@/lib/current-user";
import { runDb } from "@/lib/db";
import { DatabaseUnavailable } from "@/components/database-unavailable";

export const dynamic = "force-dynamic";

export default async function ProfileSettingsPage() {
  const userId = await requireUserId();
  const loaded = await runDb((db) =>
    Promise.all([
      db.profile.findUnique({ where: { userId } }),
      db.resume.findUnique({
        where: { userId },
        select: { id: true },
      }),
    ])
  );
  if (!loaded.ok) {
    return <DatabaseUnavailable />;
  }
  const [profile, resume] = loaded.data;

  return (
    <PageShell width="narrow">
      <div>
        <Link
          href="/applications"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Back to applications
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Profile</h1>
        <p className="text-sm text-muted-foreground">
          Parsed from your resume with local heuristics — not AI. Company and
          role on applications stay manual.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Your details</CardTitle>
          <CardDescription>
            Parse fills suggestions from the uploaded resume. Nothing is saved
            until you confirm.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProfileForm saved={profile} hasResume={Boolean(resume)} />
        </CardContent>
      </Card>
    </PageShell>
  );
}
