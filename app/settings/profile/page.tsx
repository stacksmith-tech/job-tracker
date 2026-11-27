import Link from "next/link";
import { ChangePasswordCard } from "@/components/change-password-card";
import { ExtensionTokenCard } from "@/components/extension-token-card";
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
import { listUserResumes } from "@/lib/resumes";
import { DatabaseUnavailable } from "@/components/database-unavailable";

export const dynamic = "force-dynamic";

export default async function ProfileSettingsPage() {
  const userId = await requireUserId();
  const loaded = await runDb((db) =>
    Promise.all([
      db.user.findUnique({
        where: { id: userId },
        select: { email: true },
      }),
      db.profile.findUnique({ where: { userId } }),
      listUserResumes(userId),
      db.apiToken.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          name: true,
          prefix: true,
          lastUsedAt: true,
          createdAt: true,
        },
      }),
    ])
  );
  if (!loaded.ok) {
    return <DatabaseUnavailable />;
  }
  const [account, profile, userResumes, apiTokens] = loaded.data;
  const resumes = userResumes.map((r) => ({
    id: r.id,
    label: r.label,
    fileName: r.fileName,
    isDefault: r.isDefault,
  }));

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
          Parsed from your resume with local heuristics — no paid AI required.
          Powers follow-up email drafts, Discover match scores, and Chrome
          Extension autofill.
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
          <ProfileForm
            saved={
              profile
                ? {
                    ...profile,
                    lastDigestSentAt:
                      profile.lastDigestSentAt?.toISOString() ?? null,
                  }
                : null
            }
            hasResume={resumes.length > 0}
            resumes={resumes}
            accountEmail={account?.email ?? null}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Chrome Extension &amp; API tokens</CardTitle>
          <CardDescription>
            Connect the companion extension in <code>extension/</code> for
            1-click job saving and form autofill from your profile.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ExtensionTokenCard
            tokens={apiTokens.map((t) => ({
              id: t.id,
              name: t.name,
              prefix: t.prefix,
              lastUsedAt: t.lastUsedAt?.toISOString() ?? null,
              createdAt: t.createdAt.toISOString(),
            }))}
          />
        </CardContent>
      </Card>

      {account ? (
        <Card>
          <CardHeader>
            <CardTitle>Account security &amp; password</CardTitle>
            <CardDescription>
              Update your password directly or send yourself a reset link.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ChangePasswordCard userEmail={account.email} />
          </CardContent>
        </Card>
      ) : null}
    </PageShell>
  );
}
