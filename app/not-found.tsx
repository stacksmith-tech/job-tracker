import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { PageShell } from "@/components/page-shell";

export default function NotFound() {
  return (
    <PageShell width="narrow">
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="text-sm text-muted-foreground">
        That page does not exist. Head back to your applications list.
      </p>
      <Link href="/applications" className={buttonVariants()}>
        Back to applications
      </Link>
    </PageShell>
  );
}
