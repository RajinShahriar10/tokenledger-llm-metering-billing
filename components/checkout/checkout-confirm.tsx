"use client";

import { useState } from "react";
import { Check, CreditCard, Loader2, Lock, ShieldCheck } from "lucide-react";

interface CheckoutConfirmProps {
  checkoutId: string;
  tenantName: string;
  planName: string;
  amountCents: number;
  periodLabel: string;
  includedTokens: string;
  requestsPerMinute: number;
}

export function CheckoutConfirm({
  checkoutId,
  tenantName,
  planName,
  amountCents,
  periodLabel,
  includedTokens,
  requestsPerMinute,
}: CheckoutConfirmProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const price = amountCents / 100;

  async function pay() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/checkout/${checkoutId}/confirm`, { method: "POST" });
      const body = (await response.json().catch(() => null)) as
        | { error?: { message?: string }; tenantId?: string }
        | null;
      if (!response.ok) {
        throw new Error(body?.error?.message ?? "Payment could not be completed.");
      }
      window.location.href = `/?checkout=success&tenantId=${encodeURIComponent(body?.tenantId ?? "")}`;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Payment could not be completed.");
      setPending(false);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_1.05fr]">
      <div className="order-2 lg:order-1">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#687b8f]">Order summary</p>
        <h2 className="mt-2 text-xl font-semibold tracking-tight text-[#0a2540]">
          TokenLedger {planName}
        </h2>
        <p className="mt-1 text-sm text-[#5b6b7c]">{tenantName} · billed monthly</p>

        <div className="mt-6 space-y-3 rounded-xl border border-[#e3e8ee] bg-white p-4 text-sm">
          <div className="flex justify-between">
            <span className="text-[#5b6b7c]">{planName} plan</span>
            <span className="font-medium text-[#0a2540]">${price.toFixed(2)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#5b6b7c]">Included tokens</span>
            <span className="font-medium text-[#0a2540]">{includedTokens}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#5b6b7c]">Rate limit</span>
            <span className="font-medium text-[#0a2540]">{requestsPerMinute} rpm</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#5b6b7c]">Billing period</span>
            <span className="font-medium text-[#0a2540]">{periodLabel}</span>
          </div>
          <div className="my-1 h-px bg-[#e3e8ee]" />
          <div className="flex justify-between text-base">
            <span className="font-semibold text-[#0a2540]">Total due today</span>
            <span className="font-semibold text-[#0a2540]">${price.toFixed(2)}</span>
          </div>
        </div>

        <div className="mt-4 space-y-2">
          {[
            "Cancel anytime; prorated plan changes",
            "Hard usage caps protect against runaway spend",
            "Overage billed at the plan rate",
          ].map((item) => (
            <div key={item} className="flex items-start gap-2 text-[13px] text-[#5b6b7c]">
              <Check size={14} className="mt-0.5 shrink-0 text-[#059669]" />
              {item}
            </div>
          ))}
        </div>
      </div>

      <div className="order-1 lg:order-2">
        <div className="rounded-xl border border-[#e3e8ee] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-[#0a2540]">Payment details</p>
            <div className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-[#687b8f]">
              <Lock size={11} /> Test mode
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-[#5b6b7c]">Email</span>
              <input
                readOnly
                value={`billing@${tenantName.toLowerCase().replace(/[^a-z0-9]+/g, "") || "tenant"}.example`}
                className="h-9 w-full rounded-md border border-[#d6dde6] bg-[#f7f9fb] px-3 text-sm text-[#0a2540]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-[#5b6b7c]">Card information</span>
              <div className="overflow-hidden rounded-md border border-[#d6dde6]">
                <div className="flex h-9 items-center gap-2 border-b border-[#e3e8ee] px-3 text-sm text-[#0a2540]">
                  <CreditCard size={14} className="text-[#687b8f]" />
                  4242 4242 4242 4242
                </div>
                <div className="grid grid-cols-2">
                  <div className="flex h-9 items-center border-r border-[#e3e8ee] px-3 text-sm text-[#0a2540]">
                    12 / 34
                  </div>
                  <div className="flex h-9 items-center px-3 text-sm text-[#0a2540]">424</div>
                </div>
              </div>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-[#5b6b7c]">Name on card</span>
              <input
                readOnly
                value={tenantName}
                className="h-9 w-full rounded-md border border-[#d6dde6] bg-[#f7f9fb] px-3 text-sm text-[#0a2540]"
              />
            </label>
          </div>

          {error ? (
            <p className="mt-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">
              {error}
            </p>
          ) : null}

          <button
            type="button"
            onClick={() => void pay()}
            disabled={pending}
            className="focus-ring mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-md bg-[#0a2540] text-sm font-semibold text-white transition hover:bg-[#123a5e] disabled:opacity-60"
          >
            {pending ? <Loader2 size={15} className="animate-spin" /> : <Lock size={14} />}
            {pending ? "Processing" : `Pay $${price.toFixed(2)}`}
          </button>

          <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-relaxed text-[#687b8f]">
            <ShieldCheck size={12} className="mt-0.5 shrink-0" />
            This is a local Stripe simulator. Clicking pay emits a real HMAC-signed{" "}
            <span className="font-mono">checkout.session.completed</span> event through the same webhook
            verification pipeline as production. No card is charged.
          </p>
        </div>

        <p className="mt-3 text-center text-[10px] text-[#687b8f]">
          Powered by TokenLedger · Stripe SDK signature verification
        </p>
      </div>
    </div>
  );
}
