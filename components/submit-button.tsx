"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

export function SubmitButton({
  children,
  pendingLabel,
  variant = "default",
  size = "default",
  disabled = false,
}: {
  children: string;
  pendingLabel: string;
  variant?: "default" | "destructive" | "outline" | "ghost";
  size?: "default" | "sm" | "xs";
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();

  return (
    <Button
      type="submit"
      variant={variant}
      size={size}
      disabled={pending || disabled}
    >
      {pending ? pendingLabel : children}
    </Button>
  );
}
