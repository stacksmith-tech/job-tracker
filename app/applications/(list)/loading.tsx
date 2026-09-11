import { PageShell } from "@/components/page-shell";

export default function ApplicationsLoading() {
  return (
    <PageShell>
      <div className="space-y-2">
        <div className="h-8 w-48 animate-pulse rounded-md bg-muted" />
        <div className="h-4 w-80 animate-pulse rounded-md bg-muted" />
      </div>
      <div className="h-72 animate-pulse rounded-xl bg-muted" />
      <p className="text-sm text-muted-foreground">Loading applications…</p>
    </PageShell>
  );
}
