import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { PageShell } from "@/components/page-shell";

export default function ApplicationNotFound() {
  return (
    <PageShell width="narrow">
      <h1 className="text-2xl font-semibold tracking-tight">
        Application not found
      </h1>
      <p className="text-sm text-muted-foreground">
        This application does not exist or was deleted. It will not appear in
        the list.
      </p>
      <Link href="/applications" className={buttonVariants()}>
        Back to applications
      </Link>
    </PageShell>
  );
}
