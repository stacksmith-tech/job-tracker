import { PageShell } from "@/components/page-shell";

export default function DiscoverLoading() {
  return (
    <PageShell>
      <div className="h-8 w-48 animate-pulse rounded bg-muted" />
      <div className="h-14 animate-pulse rounded-xl bg-muted" />
      <div className="h-28 animate-pulse rounded-xl bg-muted" />
      <div className="flex flex-col gap-3">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-36 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
    </PageShell>
  );
}
