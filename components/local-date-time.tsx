"use client";

import { useSyncExternalStore } from "react";

const subscribeNoop = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export type LocalDateTimeVariant = "compact" | "short" | "full";

function formatOptions(
  variant: LocalDateTimeVariant,
  isClient: boolean
): Intl.DateTimeFormatOptions {
  const tzOptions: Intl.DateTimeFormatOptions = isClient
    ? variant === "compact"
      ? {}
      : { timeZoneName: "short" }
    : { timeZone: "UTC", timeZoneName: "short" };

  if (variant === "compact") {
    return {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      ...tzOptions,
    };
  }

  if (variant === "full") {
    return {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      ...tzOptions,
    };
  }

  return {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...tzOptions,
  };
}

export function LocalDateTime({
  iso,
  variant = "short",
  className,
}: {
  iso: string;
  variant?: LocalDateTimeVariant;
  className?: string;
}) {
  const isClient = useSyncExternalStore(
    subscribeNoop,
    getClientSnapshot,
    getServerSnapshot
  );

  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return (
      <time dateTime={iso} className={className}>
        {iso}
      </time>
    );
  }

  const formatted = parsed.toLocaleString(
    "en-US",
    formatOptions(variant, isClient)
  );

  return (
    <time dateTime={iso} className={className}>
      {formatted}
    </time>
  );
}
