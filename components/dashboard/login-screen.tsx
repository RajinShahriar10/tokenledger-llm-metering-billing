"use client";

import { useState } from "react";
import { ArrowRight, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";

export function LoginScreen({ demoMode }: { demoMode: boolean }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        setError(body?.error?.message ?? "Sign in failed.");
        setPending(false);
        return;
      }
      window.location.href = "/";
    } catch {
      setError("Could not reach the server.");
      setPending(false);
    }
  }

  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden px-4 py-10">
      <div className="pointer-events-none absolute inset-0 grid-bg opacity-60" />
      <div className="relative w-full max-w-[940px]">
        <div className="grid overflow-hidden rounded-2xl border border-[var(--line)] bg-[#070d0b]/90 shadow-[0_40px_120px_rgba(0,0,0,0.55)] backdrop-blur-xl lg:grid-cols-[1.05fr_1fr]">
          <div className="relative hidden flex-col justify-between border-r border-[var(--line)] p-9 lg:flex">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--accent)] text-[#04120c] shadow-[0_0_40px_rgba(94,234,212,0.3)]">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <path d="M4 18V9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                    <path d="M9.3 18V5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                    <path d="M14.7 18v-7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                    <path d="M20 18V7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  </svg>
                </div>
                <div>
                  <p className="text-lg font-semibold leading-none tracking-tight">TokenLedger</p>
                  <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-[var(--muted)]">
                    LLM metering & billing
                  </p>
                </div>
              </div>

              <h1 className="mt-10 text-[28px] font-semibold leading-[1.15] tracking-tight">
                Every token accounted for.
                <span className="block text-[var(--accent)]">Every invoice defensible.</span>
              </h1>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-[var(--muted)]">
                A multi-tenant OpenAI-compatible gateway with pre-admission quota enforcement,
                idempotent requests, real token counts and Stripe-verified billing.
              </p>

              <div className="mt-8 grid gap-2.5">
                {[
                  "Per-tenant API keys, rate limits and hard caps",
                  "Integer micro-USD accounting with reconciliation",
                  "Signed Stripe webhooks, replay-safe by design",
                ].map((item) => (
                  <div key={item} className="flex items-center gap-2 text-[12px] text-[var(--muted)]">
                    <ShieldCheck size={13} className="shrink-0 text-emerald-400" />
                    {item}
                  </div>
                ))}
              </div>
            </div>

            <p className="mono mt-10 text-[10px] leading-relaxed text-[#4d635b]">
              POST /v1/chat/completions
              <br />
              Authorization: Bearer sk_mtr_••••••••
            </p>
          </div>

          <div className="flex flex-col justify-center p-7 sm:p-9">
            <div className="mb-7 flex items-center gap-2 lg:hidden">
              <div className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--accent)] text-[#04120c]">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path d="M4 18V9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  <path d="M9.3 18V5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  <path d="M14.7 18v-7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  <path d="M20 18V7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                </svg>
              </div>
              <p className="text-base font-semibold tracking-tight">TokenLedger</p>
            </div>

            <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/[0.07] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-emerald-300">
              <span className="live-dot" /> Operator console
            </span>
            <h2 className="mt-4 text-xl font-semibold tracking-tight">Sign in</h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
              Enter the admin password to open the metering console.
            </p>

            <form onSubmit={submit} className="mt-6 space-y-3">
              <label htmlFor="admin-password" className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                Admin password
              </label>
              <div className="relative">
                <KeyRound size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#5e746c]" />
                <Input
                  id="admin-password"
                  type="password"
                  autoComplete="current-password"
                  autoFocus
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••••"
                  className="pl-9"
                />
              </div>
              {error ? (
                <p className="rounded-lg border border-rose-400/20 bg-rose-400/[0.07] px-3 py-2 text-[11px] text-rose-200">
                  {error}
                </p>
              ) : null}
              <Button type="submit" size="lg" className="w-full" disabled={pending || password.length === 0}>
                {pending ? <Loader2 size={15} className="animate-spin" /> : null}
                {pending ? "Verifying" : "Open console"}
                {!pending ? <ArrowRight size={15} /> : null}
              </Button>
            </form>

            {demoMode ? (
              <p className="mt-5 rounded-lg border border-[var(--line)] bg-white/[0.02] px-3 py-2 text-[11px] leading-relaxed text-[var(--muted)]">
                Demo build · password{" "}
                <code className="mono rounded bg-black/40 px-1.5 py-0.5 text-[10px] text-[var(--accent)]">
                  flyrank-admin
                </code>
              </p>
            ) : null}

            <p className="mt-6 text-[10px] leading-relaxed text-[#4d635b]">
              Sessions are signed with HMAC-SHA256 and stored in an HttpOnly cookie. Repeated failed
              attempts are throttled per IP.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
