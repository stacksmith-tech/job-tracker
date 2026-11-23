import { PageShell } from "@/components/page-shell";

export default function RadarLoading() {
  return (
    <PageShell>
      <div className="h-8 w-48 animate-pulse rounded bg-muted" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-28 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
      <div className="h-44 animate-pulse rounded-xl bg-muted" />
    </PageShell>
  );
}
