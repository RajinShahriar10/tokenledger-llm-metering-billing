"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  ShieldOff,
  TerminalSquare,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/field";
import { CopyButton } from "@/components/dashboard/copy-button";
import {
  EmptyState,
  PanelHeading,
  formatWhen,
} from "@/components/dashboard/common";
import type { OverviewPayload } from "@/lib/types";
import { cn } from "@/lib/utils";

type Toast = { kind: "success" | "error"; message: string } | null;

export function KeysView({
  data,
  onRefresh,
  onToast,
}: {
  data: OverviewPayload;
  onRefresh: () => Promise<void>;
  onToast: (toast: Toast) => void;
}) {
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<{ key: string; name: string } | null>(null);
  const keys = data.keys;
  const active = keys.filter((key) => !key.revokedAt);
  const revoked = keys.filter((key) => key.revokedAt);

  async function createKey(event: React.FormEvent) {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      const response = await fetch("/api/admin/keys", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenantId: data.tenant.id, name }),
      });
      const body = (await response.json().catch(() => null)) as
        | { plaintext?: string; key?: { name: string }; error?: { message: string } }
        | null;
      if (!response.ok || !body?.plaintext) {
        throw new Error(body?.error?.message ?? "Could not create the key.");
      }
      setRevealed({ key: body.plaintext, name: body.key?.name ?? name });
      setName("");
      await onRefresh();
      onToast({ kind: "success", message: "API key created. Copy it now — it is shown once." });
    } catch (error) {
      onToast({ kind: "error", message: error instanceof Error ? error.message : "Key creation failed." });
    } finally {
      setCreating(false);
    }
  }

  async function revoke(keyId: string, keyName: string) {
    if (!window.confirm(`Revoke “${keyName}”? Requests using it will start returning 401.`)) return;
    setRevoking(keyId);
    try {
      const response = await fetch(
        `/api/admin/keys/${keyId}?tenantId=${encodeURIComponent(data.tenant.id)}`,
        { method: "DELETE" },
      );
      if (!response.ok) throw new Error("Could not revoke the key.");
      await onRefresh();
      onToast({ kind: "success", message: `Revoked “${keyName}”.` });
    } catch (error) {
      onToast({ kind: "error", message: error instanceof Error ? error.message : "Revoke failed." });
    } finally {
      setRevoking(null);
    }
  }

  const origin = typeof window === "undefined" ? "http://localhost:3000" : window.location.origin;

  return (
    <div className="fade-in space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">API keys</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
          Bearer credentials for {data.tenant.name}. Only a SHA-256 hash is stored — the plaintext is
          displayed exactly once at creation.
        </p>
      </div>

      {revealed ? (
        <Card className="border-emerald-400/30 bg-emerald-400/[0.04]">
          <CardContent className="pt-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
                  <KeyRound size={13} /> New key “{revealed.name}”
                </p>
                <p className="mt-1 text-[11px] text-[var(--muted)]">
                  Copy it into your environment now. It cannot be retrieved again.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRevealed(null)}
                className="focus-ring rounded p-1 text-[var(--muted)] hover:text-[var(--ink)]"
                aria-label="Dismiss"
              >
                <X size={14} />
              </button>
            </div>
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-[var(--line)] bg-black/40 px-3 py-2">
              <code className="mono flex-1 break-all text-[11px] text-emerald-200">{revealed.key}</code>
              <CopyButton value={revealed.key} label="Copy key" />
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <PanelHeading
              title="Active keys"
              description={`${active.length} usable credential${active.length === 1 ? "" : "s"}`}
            />
            <Badge variant="accent">{active.length} active</Badge>
          </CardHeader>
          <CardContent className="space-y-2 pt-3">
            {active.length === 0 ? (
              <EmptyState
                icon={KeyRound}
                title="No active keys"
                description="Create a key to start sending authenticated gateway requests for this tenant."
              />
            ) : (
              active.map((key) => (
                <div
                  key={key.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-black/10 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-[var(--ink)]">{key.name}</p>
                    <p className="mono mt-0.5 text-[10px] text-[var(--muted)]">
                      {key.prefix}••••••••••••
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <p className="text-[9px] uppercase tracking-wide text-[#5b726a]">Last used</p>
                      <p className="text-[10px] text-[var(--muted)]">
                        {key.lastUsedAt ? formatWhen(key.lastUsedAt) : "Never"}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => void revoke(key.id, key.name)}
                      disabled={revoking === key.id}
                    >
                      {revoking === key.id ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Trash2 size={12} />
                      )}
                      Revoke
                    </Button>
                  </div>
                </div>
              ))
            )}

            {revoked.length > 0 ? (
              <div className="pt-2">
                <p className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5b726a]">
                  <ShieldOff size={11} /> Revoked
                </p>
                <div className="space-y-1.5">
                  {revoked.map((key) => (
                    <div
                      key={key.id}
                      className="flex items-center justify-between rounded-lg border border-[var(--line)]/60 px-3 py-2 opacity-60"
                    >
                      <div>
                        <p className="text-[11px] line-through">{key.name}</p>
                        <p className="mono text-[9px] text-[var(--muted)]">{key.prefix}…</p>
                      </div>
                      <span className="text-[9px] text-[var(--muted)]">
                        revoked {key.revokedAt ? formatWhen(key.revokedAt) : ""}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <PanelHeading title="Create a key" description="Scoped to this tenant only" />
            </CardHeader>
            <CardContent>
              <form onSubmit={createKey} className="space-y-3">
                <div>
                  <label htmlFor="key-name" className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                    Key name
                  </label>
                  <Input
                    id="key-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="CI pipeline, Staging worker…"
                    maxLength={60}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={creating || name.trim().length < 2}>
                  {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                  {creating ? "Creating" : "Create API key"}
                </Button>
                <p className="text-[10px] leading-relaxed text-[#5b726a]">
                  Keys look like <span className="mono">sk_mtr_…</span> and are hashed with SHA-256
                  before storage.
                </p>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <PanelHeading title="Quick start" description="OpenAI-compatible request" />
            </CardHeader>
            <CardContent>
              <pre className="mono overflow-x-auto rounded-lg border border-[var(--line)] bg-black/40 p-3 text-[10px] leading-relaxed text-[#b7cdc5]">
{`curl ${origin}/v1/chat/completions \\
  -H "Authorization: Bearer $TOKENLEDGER_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${data.runtime.defaultModel}",
    "messages": [{"role":"user","content":"Hello"}]
  }'`}
              </pre>
              <div className="mt-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[10px] text-[var(--muted)]">
                  <TerminalSquare size={11} /> Same shape as the OpenAI API
                </span>
                <CopyButton
                  value={`curl ${origin}/v1/chat/completions -H "Authorization: Bearer $TOKENLEDGER_KEY" -H "Content-Type: application/json" -d '{"model":"${data.runtime.defaultModel}","messages":[{"role":"user","content":"Hello"}]}'`}
                  label="Copy"
                />
              </div>
            </CardContent>
          </Card>

          <div className={cn("rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-3 py-2.5 text-[10px] leading-relaxed text-amber-200/90")}>
            <p className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle size={12} /> Rotation policy
            </p>
            <p className="mt-1 text-amber-200/70">
              Revoked keys fail authentication immediately (401) but their historical usage rows stay
              in the ledger for audit.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
