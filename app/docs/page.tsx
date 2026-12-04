import Link from "next/link";
import { ArrowLeft, ArrowUpRight, BookOpen, KeyRound, Radio, ShieldCheck } from "lucide-react";

export const metadata = {
  title: "API docs — TokenLedger",
  description: "Authentication, metering headers, quota semantics and webhook verification.",
};

const NAV = [
  { href: "#quickstart", label: "Quickstart" },
  { href: "#auth", label: "Authentication" },
  { href: "#completions", label: "Chat completions" },
  { href: "#usage", label: "Usage" },
  { href: "#models", label: "Models" },
  { href: "#idempotency", label: "Idempotency" },
  { href: "#quota", label: "Quotas & rate limits" },
  { href: "#webhooks", label: "Billing webhooks" },
  { href: "#errors", label: "Errors" },
];

const BASE = "http://localhost:3000";

export default function DocsPage() {
  return (
    <main className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[#050807]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="focus-ring flex items-center gap-2 text-[13px] text-[var(--muted)] transition hover:text-[var(--ink)]">
            <ArrowLeft size={14} /> Console
          </Link>
          <div className="flex items-center gap-2">
            <BookOpen size={14} className="text-[var(--accent)]" />
            <span className="text-sm font-semibold tracking-tight">TokenLedger API</span>
            <span className="rounded-full border border-[var(--line)] px-2 py-0.5 text-[9px] uppercase tracking-wide text-[var(--muted)]">
              v1
            </span>
          </div>
          <a
            href="/api/health"
            target="_blank"
            rel="noreferrer"
            className="focus-ring flex items-center gap-1 text-[11px] text-[var(--muted)] transition hover:text-[var(--ink)]"
          >
            Health <ArrowUpRight size={12} />
          </a>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[200px_1fr]">
        <aside className="hidden lg:block">
          <nav className="sticky top-24 space-y-0.5">
            <p className="px-2 pb-2 text-[9px] font-semibold uppercase tracking-[0.16em] text-[#5b726a]">
              Reference
            </p>
            {NAV.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="block rounded-md px-2 py-1.5 text-[12px] text-[var(--muted)] transition hover:bg-white/[0.04] hover:text-[var(--ink)]"
              >
                {item.label}
              </a>
            ))}
          </nav>
        </aside>

        <article className="min-w-0 space-y-10">
          <section>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
              API reference
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">
              Metered completions, one API
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
              TokenLedger exposes an OpenAI-compatible chat endpoint and returns metering metadata on
              every response: token counts, provider cost, quota state and a request ID suitable for
              audit. Authentication is per-tenant, and every call is admitted against quota and rate
              limits before the model runs.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Badge icon={ShieldCheck}>Hash-only API keys</Badge>
              <Badge icon={Radio}>Pre-admission quota</Badge>
              <Badge icon={KeyRound}>Replay-safe idempotency</Badge>
            </div>
          </section>

          <Section id="quickstart" title="Quickstart">
            <p>
              Create a key in the console under <strong>API keys</strong>, then send a request. The
              gateway forwards to a local Ollama model and returns real token counts.
            </p>
            <Code
              title="curl"
              code={`curl ${BASE}/v1/chat/completions \\
  -H "Authorization: Bearer $TOKENLEDGER_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "qwen2.5:3b",
    "messages": [
      { "role": "user", "content": "Explain token metering in one sentence." }
    ],
    "max_tokens": 128
  }'`}
            />
            <Code
              title="Response"
              code={`{
  "id": "chatcmpl_req_9f2c...",
  "object": "chat.completion",
  "created": 1764883200,
  "model": "qwen2.5:3b",
  "choices": [{
    "index": 0,
    "message": { "role": "assistant", "content": "Token metering counts..." },
    "finish_reason": "stop"
  }],
  "usage": {
    "prompt_tokens": 24,
    "completion_tokens": 61,
    "total_tokens": 85
  }
}`}
            />
          </Section>

          <Section id="auth" title="Authentication">
            <p>
              Send a tenant API key as a bearer token. Keys are prefixed{" "}
              <code className="mono text-[var(--accent)]">sk_mtr_</code> and stored only as SHA-256
              hashes. Revoking a key invalidates it immediately while preserving historical ledger rows.
            </p>
            <Code title="Header" code={`Authorization: Bearer sk_mtr_...`} />
            <Callout>
              A missing or invalid key returns <code>401</code> with{" "}
              <code>WWW-Authenticate: Bearer</code>. Keys are tenant-scoped: usage, quota and billing
              never cross tenants.
            </Callout>
          </Section>

          <Section id="completions" title="POST /v1/chat/completions">
            <Endpoint method="POST" path="/v1/chat/completions" />
            <p>
              Accepts an OpenAI-shaped body. Streaming is rejected with a clear error so that token
              settlement is always atomic.
            </p>
            <Table
              rows={[
                ["model", "string", "One of the model IDs from GET /v1/models. Defaults to the configured model."],
                ["messages", "array", "1–64 messages with roles system, user or assistant."],
                ["max_tokens", "integer", "1–4096. Used as the pre-admission reservation and sent as num_predict."],
                ["temperature", "number", "0–2. Default 0.2."],
                ["stream", "boolean", "Must be false or omitted."],
              ]}
            />
            <h3 className="mt-6 text-sm font-semibold">Metering response headers</h3>
            <Table
              rows={[
                ["x-request-id", "Stable request ID, also echoed in the body ID."],
                ["x-meter-prompt-tokens", "Input tokens counted by the provider."],
                ["x-meter-completion-tokens", "Output tokens generated by the provider."],
                ["x-meter-total-tokens", "Sum of input and output tokens."],
                ["x-meter-cost-micros", "Provider cost in integer micro-USD."],
                ["x-quota-used-tokens", "Tokens consumed in the current billing period."],
                ["x-quota-remaining-tokens", "Tokens left before the allowance is exhausted."],
                ["x-idempotent-replay", "true when a stored response was replayed."],
              ]}
              headers={["Header", "Meaning"]}
            />
          </Section>

          <Section id="usage" title="GET /v1/usage">
            <Endpoint method="GET" path="/v1/usage" />
            <p>
              Tenant-facing usage snapshot for the current calendar month: request counts, token split,
              quota, projected invoice and rate limit. Authenticated with the same bearer key.
            </p>
            <Code
              title="Response shape"
              code={`{
  "tenant": { "id": "ten_...", "name": "Acme AI", "plan": "pro" },
  "period": { "key": "2026-12", "days_remaining": 27 },
  "usage": {
    "requests": 1284,
    "success_requests": 1271,
    "error_requests": 3,
    "blocked_requests": 10,
    "prompt_tokens": 812000,
    "completion_tokens": 244000,
    "total_tokens": 1056000,
    "provider_cost_micros": 92400
  },
  "quota": {
    "included_tokens": 2000000,
    "used_tokens": 1056000,
    "remaining_tokens": 944000,
    "overage_tokens": 0,
    "usage_pct": 52.8,
    "hard_cap": false,
    "blocked": false
  },
  "invoice": {
    "subscription_micros": 49000000,
    "overage_micros": 0,
    "total_micros": 49000000
  }
}`}
            />
          </Section>

          <Section id="models" title="GET /v1/models">
            <Endpoint method="GET" path="/v1/models" />
            <p>
              Lists available models with context windows and the modelled per-million-token prices used
              for provider cost accounting.
            </p>
            <Code
              title="Response"
              code={`{
  "object": "list",
  "data": [{
    "id": "qwen2.5:3b",
    "object": "model",
    "owned_by": "tokenledger",
    "context_window": 32768,
    "pricing": {
      "input_micros_per_mtok": 60000,
      "output_micros_per_mtok": 180000
    }
  }]
}`}
            />
          </Section>

          <Section id="idempotency" title="Idempotency">
            <p>
              Add an <code>Idempotency-Key</code> header to make retries safe. The gateway stores a
              fingerprint of the normalized request. Repeating the same key and payload returns the exact
              stored response and bills nothing.
            </p>
            <Table
              rows={[
                ["Same key, same payload", "Stored response replayed; x-idempotent-replay: true; no new tokens."],
                ["Same key, different payload", "409 idempotency_key_reuse."],
                ["Same key while in flight", "409 idempotency_in_progress."],
                ["Abandoned pending row", "Settled to upstream_error by reconciliation after 10 minutes."],
              ]}
              headers={["Case", "Behaviour"]}
            />
            <Callout>
              The key is unique per tenant, not global. Replays win over quota so a paid response is never
              lost because the allowance was exhausted after the fact.
            </Callout>
          </Section>

          <Section id="quota" title="Quotas & rate limits">
            <p>
              Admission is checked before the upstream call. The gateway reserves{" "}
              <code>estimated prompt tokens + max_tokens</code>, includes other in-flight reservations,
              and only then admits the request.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ["Free", "50K tokens · hard cap", "20 rpm"],
                ["Pro", "2M tokens · overage $1.20/M", "120 rpm"],
                ["Scale", "15M tokens · overage $0.80/M", "600 rpm"],
              ].map(([name, quota, rpm]) => (
                <div key={name} className="panel-2 p-3">
                  <p className="text-xs font-semibold">{name}</p>
                  <p className="mt-1 text-[11px] text-[var(--muted)]">{quota}</p>
                  <p className="mono mt-1 text-[10px] text-[var(--accent)]">{rpm}</p>
                </div>
              ))}
            </div>
            <p className="mt-3">
              Rate limits use a fixed one-minute window keyed by tenant. Exceeding either returns{" "}
              <code>429</code> with a <code>retry-after</code> header. Hard-capped tenants receive{" "}
              <code>quota_exceeded</code>; paid plans continue into metered overage.
            </p>
          </Section>

          <Section id="webhooks" title="Billing webhooks">
            <Endpoint method="POST" path="/api/stripe/webhook" />
            <p>
              The handler reads the raw request body and verifies the{" "}
              <code>Stripe-Signature</code> header with the official SDK and{" "}
              <code>STRIPE_WEBHOOK_SECRET</code>. Verified event IDs are recorded and processed
              at-most-once.
            </p>
            <Table
              rows={[
                ["checkout.session.completed", "Activates the purchased plan for the tenant in metadata."],
                ["customer.subscription.deleted", "Moves the tenant back to Free and clears the subscription ID."],
                ["invoice.paid", "Records a paid invoice in the billing event log."],
                ["invoice.payment_failed", "Records the failure; the account stays active for retry."],
              ]}
              headers={["Event", "Effect"]}
            />
            <Callout>
              Forged signatures are rejected with <code>400</code> and recorded as{" "}
              <code>signature.verification_failed</code>. Duplicate events return{" "}
              <code>200</code> with <code>duplicate: true</code>.
            </Callout>
          </Section>

          <Section id="errors" title="Errors">
            <p>
              Errors use a consistent envelope. Machine-readable codes are stable; messages are safe to
              display to a developer.
            </p>
            <Code
              title="Error envelope"
              code={`{
  "error": {
    "message": "Monthly token quota reached (50,000 of 50,000 used).",
    "type": "rate_limit_error",
    "code": "quota_exceeded",
    "param": null
  }
}`}
            />
            <Table
              rows={[
                ["401", "missing_api_key / invalid_api_key", "Bad or revoked bearer token."],
                ["400", "invalid_request / model_not_found", "Malformed body or unsupported model."],
                ["409", "idempotency_key_reuse", "Key reused with a different payload."],
                ["429", "rate_limit_exceeded", "Tenant exceeded requests per minute."],
                ["429", "quota_exceeded", "Hard cap reached; upgrade or wait for reset."],
                ["502", "upstream_error / model_timeout", "Provider failed; no tokens are billed."],
              ]}
              headers={["Status", "Code", "When"]}
            />
          </Section>

          <div className="border-t border-[var(--line)] pt-6 text-[11px] leading-relaxed text-[var(--muted)]">
            <p>
              Tip: the admin console&apos;s <strong>Playground</strong> exercises this exact pipeline with
              a signed-in session instead of a bearer key. The <strong>Requests</strong> view shows the
              ledger rows produced by both paths.
            </p>
          </div>
        </article>
      </div>
    </main>
  );
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 space-y-3">
      <h2 className="border-b border-[var(--line)] pb-2 text-lg font-semibold tracking-tight">{title}</h2>
      <div className="space-y-3 text-[13px] leading-relaxed text-[var(--muted)] [&_strong]:text-[var(--ink)] [&_code]:rounded [&_code]:bg-black/40 [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[11px] [&_code]:text-[#b7cdc5]">
        {children}
      </div>
    </section>
  );
}

function Endpoint({ method, path }: { method: string; path: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-black/25 px-3 py-2">
      <span className="rounded border border-emerald-400/25 bg-emerald-400/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-emerald-300">
        {method}
      </span>
      <code className="mono text-[12px] text-[var(--ink)]">{path}</code>
    </div>
  );
}

function Code({ title, code }: { title: string; code: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-[var(--line)] bg-[#060b09]">
      <div className="flex items-center justify-between border-b border-[var(--line)] px-3 py-1.5">
        <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[#5b726a]">{title}</span>
      </div>
      <pre className="mono overflow-x-auto p-3 text-[11px] leading-relaxed text-[#b7cdc5]">{code}</pre>
    </div>
  );
}

function Table({
  rows,
  headers = ["Field", "Details"],
}: {
  rows: string[][];
  headers?: string[];
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--line)]">
      <table className="w-full min-w-[520px] text-left text-[11px]">
        <thead>
          <tr className="border-b border-[var(--line)] bg-white/[0.02] text-[9px] uppercase tracking-[0.1em] text-[var(--muted)]">
            {headers.map((header) => (
              <th key={header} className="px-3 py-2 font-semibold">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-b border-[var(--line)]/60 last:border-0">
              {row.map((cell, cellIndex) => (
                <td
                  key={cellIndex}
                  className={
                    cellIndex === 0
                      ? "mono px-3 py-2 align-top text-[10px] text-[var(--accent)]"
                      : "px-3 py-2 align-top text-[var(--muted)]"
                  }
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Callout({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-amber-400/20 bg-amber-400/[0.05] px-3 py-2.5 text-[11px] leading-relaxed text-amber-200/90 [&_code]:bg-black/30 [&_code]:text-amber-100">
      {children}
    </div>
  );
}

function Badge({
  icon: Icon,
  children,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-white/[0.02] px-2.5 py-1 text-[10px] text-[var(--muted)]">
      <Icon size={11} className="text-[var(--accent)]" />
      {children}
    </span>
  );
}
