import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { getDb } from "@/lib/db";
import { getCheckoutSession } from "@/lib/server/webhooks";
import { getTenant, getPlan } from "@/lib/server/tenants";
import { formatExactTokens } from "@/lib/money";
import { periodLabel, periodKey } from "@/lib/time";
import { CheckoutConfirm } from "@/components/checkout/checkout-confirm";

export const dynamic = "force-dynamic";

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const db = getDb();
  const session = getCheckoutSession(db, id);
  if (!session) notFound();

  const tenant = getTenant(db, session.tenant_id);
  const plan = getPlan(db, session.plan_id);
  if (!tenant || !plan) notFound();

  return (
    <main className="stripe-surface min-h-screen px-4 py-8 sm:py-14">
      <div className="mx-auto w-full max-w-[980px]">
        <div className="mb-6 flex items-center justify-between">
          <Link
            href={`/?tenantId=${tenant.id}`}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#5b6b7c] transition hover:text-[#0a2540]"
          >
            <ArrowLeft size={13} /> Back to console
          </Link>
          <div className="flex items-center gap-2">
            <div className="grid h-7 w-7 place-items-center rounded-md bg-[#0a2540] text-white">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M4 18V9" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
                <path d="M9.3 18V5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
                <path d="M14.7 18v-7" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
                <path d="M20 18V7" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
              </svg>
            </div>
            <span className="text-sm font-semibold tracking-tight text-[#0a2540]">TokenLedger</span>
          </div>
        </div>

        <div className="rounded-2xl border border-[#e3e8ee] bg-[#fbfcfe] p-6 shadow-[0_30px_80px_rgba(10,37,64,0.10)] sm:p-9">
          {session.status === "completed" ? (
            <div className="mx-auto max-w-md py-10 text-center">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 size={24} />
              </div>
              <h1 className="mt-4 text-2xl font-semibold tracking-tight text-[#0a2540]">
                {plan.name} is active
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#5b6b7c]">
                {tenant.name} has been upgraded and the invoice is paid. Your new quota and rate
                limits are already in effect.
              </p>
              <Link
                href={`/?tenantId=${tenant.id}&checkout=success`}
                className="mt-6 inline-flex h-10 items-center justify-center rounded-md bg-[#0a2540] px-5 text-sm font-semibold text-white transition hover:bg-[#123a5e]"
              >
                Open the console
              </Link>
            </div>
          ) : session.provider === "stripe" && session.url ? (
            <div className="mx-auto max-w-md py-10 text-center">
              <h1 className="text-xl font-semibold tracking-tight text-[#0a2540]">
                Continue in Stripe Checkout
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#5b6b7c]">
                This session was created with a real Stripe test key. Finish payment in the hosted
                Stripe page, then return here.
              </p>
              <a
                href={session.url}
                className="mt-6 inline-flex h-10 items-center justify-center rounded-md bg-[#0a2540] px-5 text-sm font-semibold text-white transition hover:bg-[#123a5e]"
              >
                Open Stripe Checkout
              </a>
            </div>
          ) : (
            <>
              <div className="mb-7 flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-[#d6dde6] bg-white px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5b6b7c]">
                  Local Stripe simulator
                </span>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-emerald-700">
                  Signed webhook
                </span>
              </div>
              <CheckoutConfirm
                checkoutId={session.id}
                tenantName={tenant.name}
                planName={plan.name}
                amountCents={session.amount_cents}
                periodLabel={periodLabel(periodKey())}
                includedTokens={formatExactTokens(plan.includedTokens)}
                requestsPerMinute={plan.requestsPerMinute}
              />
            </>
          )}
        </div>

        <p className="mt-4 text-center text-[10px] text-[#8494a5]">
          Session {session.id} · {session.provider} · {session.status}
        </p>
      </div>
    </main>
  );
}
