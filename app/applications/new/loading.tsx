import { PageShell } from "@/components/page-shell";

export default function NewApplicationLoading() {
  return (
    <PageShell width="narrow">
      <div className="h-8 w-56 animate-pulse rounded-md bg-muted" />
      <div className="h-80 animate-pulse rounded-xl bg-muted" />
      <p className="text-sm text-muted-foreground">Loading form…</p>
    </PageShell>
  );
}
