"use client";

import { useState } from "react";
import {
  Braces,
  CornerDownLeft,
  Gauge,
  Hash,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Timer,
  TriangleAlert,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, Textarea } from "@/components/ui/field";
import { PanelHeading } from "@/components/dashboard/common";
import { CopyButton } from "@/components/dashboard/copy-button";
import { MODELS } from "@/lib/plans";
import type { CompletionReceipt, OverviewPayload } from "@/lib/types";
import { formatExactTokens, formatTokens, formatUsd } from "@/lib/money";
import { cn } from "@/lib/utils";

type Toast = { kind: "success" | "error"; message: string } | null;

interface PlaygroundResponse {
  ok: boolean;
  receipt?: CompletionReceipt;
  response?: unknown;
  error?: string;
  code?: string;
  status?: number;
}

const EXAMPLES = [
  "Explain usage-based billing to a new engineer in two sentences.",
  "Summarise why idempotency keys matter for a metered API.",
  "Return a compact JSON object describing a quota check.",
];

export function PlaygroundView({
  data,
  onRefresh,
  onToast,
}: {
  data: OverviewPayload;
  onRefresh: () => Promise<void>;
  onToast: (toast: Toast) => void;
}) {
  const [prompt, setPrompt] = useState(EXAMPLES[0]);
  const [model, setModel] = useState(data.runtime.defaultModel);
  const [maxTokens, setMaxTokens] = useState(256);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<PlaygroundResponse | null>(null);
  const [showJson, setShowJson] = useState(false);
  const [elapsed, setElapsed] = useState<number | null>(null);

  async function send() {
    if (pending || prompt.trim().length === 0) return;
    setPending(true);
    setResult(null);
    setElapsed(null);
    const started = performance.now();
    try {
      const response = await fetch("/api/admin/playground", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantId: data.tenant.id,
          prompt,
          model,
          maxTokens,
          idempotencyKey: idempotencyKey.trim() || null,
        }),
      });
      const body = (await response.json()) as PlaygroundResponse;
      setElapsed(Math.round(performance.now() - started));
      if (!response.ok || !body.ok) {
        setResult(body);
        onToast({
          kind: "error",
          message: `${body.code ?? "request_failed"}: ${body.error ?? "Request failed."}`,
        });
      } else {
        setResult(body);
        onToast({
          kind: "success",
          message: body.receipt?.replay
            ? "Idempotent replay — no new tokens were billed."
            : `Metered ${formatExactTokens(body.receipt?.totalTokens ?? 0)} tokens.`,
        });
        await onRefresh();
      }
    } catch {
      setResult({ ok: false, error: "Could not reach the gateway.", code: "network_error" });
      onToast({ kind: "error", message: "Could not reach the gateway." });
    } finally {
      setPending(false);
    }
  }

  const receipt = result?.ok ? result.receipt : undefined;

  return (
    <div className="fade-in space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Playground</h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
            Requests here run through the exact same pipeline as the public gateway: rate limit,
            quota admission, upstream call, token settlement and rollups.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="info">{data.plan.requestsPerMinute} rpm</Badge>
          <Badge variant={data.quota.blocked ? "warn" : "success"}>
            {formatTokens(data.quota.remainingTokens)} tokens left
          </Badge>
          <Badge variant="violet">{data.runtime.llmMode === "ollama" ? "Ollama" : "Mock engine"}</Badge>
        </div>
      </div>

      {data.quota.blocked ? (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/25 bg-amber-400/[0.06] px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-200">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" />
          This tenant has hit its hard cap. Requests will return 429 until you upgrade the plan or the
          billing period resets.
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[1.05fr_1fr]">
        <Card className="flex flex-col">
          <CardHeader className="flex-row items-center justify-between">
            <PanelHeading title="Compose" description="OpenAI-shaped chat request" />
            <Badge variant="default">{data.tenant.name}</Badge>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                  Model
                </span>
                <Select value={model} onChange={(event) => setModel(event.target.value)} className="text-xs">
                  {MODELS.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.label}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                  Max tokens
                </span>
                <Select
                  value={maxTokens}
                  onChange={(event) => setMaxTokens(Number(event.target.value))}
                  className="text-xs"
                >
                  {[64, 128, 256, 512, 1024].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </Select>
              </label>
            </div>

            <label className="flex flex-1 flex-col">
              <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                Prompt
              </span>
              <Textarea
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                className="min-h-[190px] flex-1 text-[13px]"
                maxLength={8_000}
                placeholder="Ask the model something…"
              />
              <span className="mt-1 text-right text-[10px] text-[#5b726a]">
                {prompt.length} / 8,000 chars
              </span>
            </label>

            <label className="block">
              <span className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                <Hash size={10} /> Idempotency key (optional)
              </span>
              <input
                value={idempotencyKey}
                onChange={(event) => setIdempotencyKey(event.target.value)}
                placeholder="e.g. job-2026-12-04-001"
                className="focus-ring h-8 w-full rounded-lg border border-[var(--line)] bg-black/20 px-2.5 text-xs text-[var(--ink)] placeholder:text-[#5e746c]"
                maxLength={200}
              />
              <span className="mt-1 block text-[10px] leading-relaxed text-[#5b726a]">
                Reusing the key with the same payload replays the stored response and bills nothing.
              </span>
            </label>

            <div className="flex items-center gap-2">
              <Button onClick={() => void send()} disabled={pending || prompt.trim().length === 0} className="flex-1">
                {pending ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                {pending ? "Waiting for model" : "Send metered request"}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Reset"
                onClick={() => {
                  setPrompt(EXAMPLES[0]);
                  setResult(null);
                  setElapsed(null);
                }}
              >
                <RotateCcw size={14} />
              </Button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => setPrompt(example)}
                  className="focus-ring rounded-full border border-[var(--line)] px-2 py-1 text-[9px] text-[var(--muted)] transition hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
                >
                  {example.slice(0, 34)}…
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="flex flex-col">
          <CardHeader className="flex-row items-center justify-between">
            <PanelHeading title="Completion" description="Response + metering receipt" />
            <div className="flex items-center gap-1.5">
              {receipt?.replay ? <Badge variant="violet">Replay</Badge> : null}
              {result ? (
                <Badge variant={result.ok ? "success" : "error"}>
                  {result.ok ? "200 OK" : `HTTP ${result.status ?? 400}`}
                </Badge>
              ) : null}
            </div>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-3">
            {!result ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--line)] px-6 py-12 text-center">
                <span className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--line)] bg-white/[0.02] text-[var(--accent)]">
                  <Sparkles size={17} />
                </span>
                <p className="mt-3 text-sm font-medium">Nothing sent yet</p>
                <p className="mt-1 max-w-xs text-[11px] leading-relaxed text-[var(--muted)]">
                  Send a prompt to see live token counts, provider cost and the post-request quota
                  state.
                </p>
              </div>
            ) : result.ok && receipt ? (
              <>
                <div className="rounded-xl border border-[var(--line)] bg-black/25 p-3">
                  <p className="whitespace-pre-wrap text-[12px] leading-relaxed text-[#d8e8e2]">
                    {receipt.content}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Metric icon={Zap} label="Total tokens" value={formatExactTokens(receipt.totalTokens)} accent />
                  <Metric icon={CornerDownLeft} label="In / Out" value={`${formatExactTokens(receipt.promptTokens)} / ${formatExactTokens(receipt.completionTokens)}`} />
                  <Metric icon={Timer} label="Latency" value={`${receipt.latencyMs}ms`} />
                  <Metric icon={Gauge} label="Provider cost" value={formatUsd(receipt.providerCostMicros, true)} />
                </div>

                <div className="rounded-xl border border-[var(--line)] bg-black/15 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                      Quota after request
                    </span>
                    <span className="num text-[11px] text-[var(--ink)]">
                      {formatTokens(receipt.quota.usedTokens)} / {formatTokens(receipt.quota.includedTokens)}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className={cn(
                        "h-full rounded-full",
                        receipt.quota.usagePct >= 100 ? "bg-rose-400" : receipt.quota.usagePct >= 85 ? "bg-amber-400" : "bg-[var(--accent)]",
                      )}
                      style={{ width: `${Math.min(100, receipt.quota.usagePct)}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex justify-between text-[10px] text-[var(--muted)]">
                    <span>{receipt.quota.usagePct.toFixed(2)}% used</span>
                    <span>{formatExactTokens(receipt.quota.remainingTokens)} remaining</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[10px] text-[var(--muted)]">
                  <span className="mono rounded border border-[var(--line)] px-1.5 py-0.5">{receipt.requestId}</span>
                  <span className="mono rounded border border-[var(--line)] px-1.5 py-0.5">{receipt.model}</span>
                  <span className="mono rounded border border-[var(--line)] px-1.5 py-0.5">
                    finish: {receipt.finishReason}
                  </span>
                  {elapsed !== null ? <span>round trip {elapsed}ms</span> : null}
                  <button
                    type="button"
                    onClick={() => setShowJson((value) => !value)}
                    className="focus-ring ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 transition hover:text-[var(--ink)]"
                  >
                    <Braces size={11} /> {showJson ? "Hide" : "Show"} raw JSON
                  </button>
                </div>

                {showJson ? (
                  <div className="relative">
                    <pre className="mono max-h-64 overflow-auto rounded-xl border border-[var(--line)] bg-black/50 p-3 text-[10px] leading-relaxed text-[#b7cdc5]">
                      {JSON.stringify(result.response, null, 2)}
                    </pre>
                    <div className="absolute right-2 top-2">
                      <CopyButton value={JSON.stringify(result.response, null, 2)} label="Copy" />
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="space-y-3">
                <div className="flex items-start gap-2 rounded-xl border border-rose-400/25 bg-rose-400/[0.06] p-3 text-rose-100">
                  <TriangleAlert size={15} className="mt-0.5 shrink-0 text-rose-300" />
                  <div>
                    <p className="text-[12px] font-medium">{result.error ?? "Request failed."}</p>
                    <p className="mono mt-1 text-[10px] text-rose-200/70">
                      code: {result.code ?? "unknown"} · status: {result.status ?? "?"}
                    </p>
                  </div>
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--muted)]">
                  The rejected attempt is still written to the ledger so operators can audit quota
                  blocks, rate limits and invalid requests.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
  accent = false,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-lg border border-[var(--line)] bg-black/15 px-2.5 py-2">
      <p className="flex items-center gap-1 text-[9px] uppercase tracking-[0.1em] text-[#5b726a]">
        <Icon size={10} /> {label}
      </p>
      <p className={cn("num mt-1 text-[12px] font-semibold", accent ? "text-[var(--accent)]" : "text-[var(--ink)]")}>
        {value}
      </p>
    </div>
  );
}
