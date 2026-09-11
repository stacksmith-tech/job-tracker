import { buttonVariants } from "@/components/ui/button";
import { postingUrl } from "@/lib/job-url";

export function VisitLink({
  url,
  size = "sm",
}: {
  url: string | null | undefined;
  size?: "xs" | "sm";
}) {
  const href = postingUrl(url);
  if (!href) return null;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonVariants({ variant: "outline", size })}
    >
      Visit
    </a>
  );
}
