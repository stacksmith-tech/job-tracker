import { PageShell } from "@/components/page-shell";

export default function ProfileSettingsLoading() {
  return (
    <PageShell width="narrow">
      <div className="h-8 w-40 animate-pulse rounded-md bg-muted" />
      <div className="h-56 animate-pulse rounded-xl bg-muted" />
      <p className="text-sm text-muted-foreground">Loading profile…</p>
    </PageShell>
  );
}
