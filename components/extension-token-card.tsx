"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Check, Copy, KeyRound, Trash2 } from "lucide-react";
import {
  createExtensionToken,
  revokeExtensionToken,
} from "@/app/actions/api-tokens";
import { useToast } from "@/components/toast-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type ExtensionTokenSummary = {
  id: string;
  name: string;
  prefix: string;
  lastUsedAt: string | null;
  createdAt: string;
};

export function ExtensionTokenCard({
  tokens,
}: {
  tokens: ExtensionTokenSummary[];
}) {
  const [name, setName] = useState("Chrome Extension");
  const [newToken, setNewToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const copyTimerRef = useRef<number | null>(null);
  const toast = useToast();

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNewToken(null);
    startTransition(async () => {
      try {
        const res = await createExtensionToken(name);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setNewToken(res.token);
        setName("Chrome Extension");
        toast.success("Extension token created");
      } catch {
        setError("Could not create extension token.");
      }
    });
  }

  function handleRevoke(token: ExtensionTokenSummary) {
    if (
      !window.confirm(
        `Revoke "${token.name}"? Any Chrome extension using it will disconnect immediately.`
      )
    ) {
      return;
    }
    setError(null);
    startTransition(async () => {
      try {
        await revokeExtensionToken(token.id);
        toast.success(`Revoked "${token.name}"`);
      } catch {
        setError("Could not revoke token.");
      }
    });
  }

  async function handleCopy() {
    if (!newToken) return;
    try {
      await navigator.clipboard.writeText(newToken);
      setCopied(true);
      toast.success("Token copied to clipboard");
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy token.");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        onSubmit={handleCreate}
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
      >
        <div className="flex flex-1 flex-col gap-1.5 sm:max-w-xs">
          <Label htmlFor="extension-token-label">Token label</Label>
          <Input
            id="extension-token-label"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Token label (e.g. Laptop Chrome)"
          />
        </div>
        <Button type="submit" disabled={isPending}>
          <KeyRound className="size-4" />
          {isPending ? "Generating…" : "Generate extension token"}
        </Button>
      </form>

      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}

      {newToken ? (
        <div className="flex flex-col gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3">
          <p className="text-xs font-medium text-emerald-900 dark:text-emerald-200">
            Copy this token now — it won&apos;t be shown again. Paste it into
            the Job Tracker Chrome extension popup.
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 overflow-x-auto rounded border bg-background px-2.5 py-1.5 font-mono text-xs">
              {newToken}
            </code>
            <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
              {copied ? (
                <>
                  <Check className="size-3.5" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="size-3.5" />
                  Copy
                </>
              )}
            </Button>
          </div>
        </div>
      ) : null}

      {tokens.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {tokens.map((token) => (
            <li
              key={token.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
            >
              <div className="min-w-0">
                <p className="font-medium">{token.name}</p>
                <p className="font-mono text-xs text-muted-foreground">
                  {token.prefix}••••••••
                  {token.lastUsedAt ? (
                    <>
                      {" · Last used "}
                      <time dateTime={token.lastUsedAt} suppressHydrationWarning>
                        {new Date(token.lastUsedAt).toLocaleDateString()}
                      </time>
                    </>
                  ) : (
                    " · Never used"
                  )}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={isPending}
                onClick={() => handleRevoke(token)}
              >
                <Trash2 className="size-3.5" />
                Revoke
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">
          No active tokens yet. Generate one to connect the companion Chrome
          extension in the <code className="font-mono">extension/</code> folder.
        </p>
      )}

      <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">
          Install the Chrome Extension (30 seconds)
        </p>
        <ol className="mt-1.5 list-decimal space-y-1 pl-4">
          <li>
            Open <code className="font-mono">chrome://extensions</code> and
            enable <strong>Developer mode</strong>.
          </li>
          <li>
            Click <strong>Load unpacked</strong> and select the{" "}
            <code className="font-mono">extension/</code> folder in this repo.
          </li>
          <li>
            Open the extension popup, paste your app URL and token, then use{" "}
            <strong>Autofill Form</strong> or <strong>Save Job</strong> on any
            posting.
          </li>
        </ol>
      </div>
    </div>
  );
}
