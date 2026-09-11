import { PageShell } from "@/components/page-shell";

export function DatabaseUnavailable() {
  return (
    <PageShell width="narrow">
      <h1 className="text-2xl font-semibold tracking-tight">
        Couldn’t load applications
      </h1>
      <p className="text-sm text-muted-foreground">
        Something went wrong. Please try again in a moment.
      </p>
    </PageShell>
  );
}
