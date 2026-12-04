"use client";

import Link from "next/link";
import {
  BookOpen,
  ChevronRight,
  CreditCard,
  LogOut,
  Radio,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/field";
import { NAV_ITEMS, type View } from "@/components/dashboard/nav";
import type { OverviewPayload } from "@/lib/types";
import { formatTokens } from "@/lib/money";
import { cn } from "@/lib/utils";

export function Sidebar({
  data,
  view,
  onNavigate,
  onLogout,
}: {
  data: OverviewPayload;
  view: View;
  onNavigate: (view: View) => void;
  onLogout: () => void;
}) {
  const { tenant, plan, quota, runtime } = data;

  return (
    <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r border-[var(--line)] bg-[#060b09]/80 backdrop-blur lg:flex">
      <div className="flex items-center gap-2.5 px-5 pb-6 pt-6">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--accent)] text-[#04120c] shadow-[0_0_30px_rgba(94,234,212,0.25)]">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path d="M4 18V9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M9.3 18V5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M14.7 18v-7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M20 18V7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        </div>
        <div>
          <p className="text-[15px] font-semibold leading-none tracking-tight">TokenLedger</p>
          <p className="mt-1 text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">
            Metering & billing
          </p>
        </div>
      </div>

      <div className="px-3">
        <p className="px-2 pb-2 text-[9px] font-semibold uppercase tracking-[0.16em] text-[#5b726a]">
          Workspace
        </p>
        <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-[var(--line)] bg-white/[0.02] px-3 py-2.5">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-400/10 text-[11px] font-semibold text-emerald-300">
            {tenant.name.slice(0, 2).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-medium">{tenant.name}</p>
            <p className="truncate text-[10px] text-[var(--muted)]">{tenant.slug}</p>
          </div>
        </div>

        <nav className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const active = view === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={cn(
                  "focus-ring group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition",
                  active
                    ? "bg-emerald-400/[0.09] text-[var(--ink)]"
                    : "text-[var(--muted)] hover:bg-white/[0.035] hover:text-[var(--ink)]",
                )}
              >
                <Icon
                  size={15}
                  className={active ? "text-[var(--accent)]" : "text-[#5f776f] group-hover:text-[var(--muted)]"}
                />
                <span className="flex-1">{item.label}</span>
                {active ? <ChevronRight size={13} className="text-[var(--accent)]" /> : null}
              </button>
            );
          })}
          <Link
            href="/docs"
            target="_blank"
            className="focus-ring group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-[var(--muted)] transition hover:bg-white/[0.035] hover:text-[var(--ink)]"
          >
            <BookOpen size={15} className="text-[#5f776f]" />
            <span className="flex-1">API docs</span>
            <span className="text-[9px] uppercase tracking-wide text-[#4d635b]">↗</span>
          </Link>
        </nav>
      </div>

      <div className="mt-auto space-y-3 px-3 pb-4">
        <div className="rounded-xl border border-[var(--line)] bg-white/[0.02] p-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
              {plan.name} plan
            </span>
            <Badge variant={plan.id === "free" ? "default" : "accent"}>
              {formatTokens(quota.usedTokens)} / {formatTokens(quota.includedTokens)}
            </Badge>
          </div>
          <Progress
            value={quota.usagePct}
            tone={quota.blocked ? "danger" : quota.usagePct > 85 ? "warn" : "accent"}
            className="mt-2.5"
          />
          <p className="mt-2 text-[10px] leading-relaxed text-[var(--muted)]">
            {quota.blocked
              ? "Quota exhausted — requests are blocked."
              : `${formatTokens(quota.remainingTokens)} tokens left this period.`}
          </p>
          <Button
            size="sm"
            variant="secondary"
            className="mt-2.5 h-7 w-full text-[11px]"
            onClick={() => onNavigate("billing")}
          >
            <CreditCard size={12} /> Manage billing
          </Button>
        </div>

        <div className="space-y-1.5 px-1">
          <div className="flex items-center gap-2 text-[10px] text-[var(--muted)]">
            <Radio size={11} className={runtime.llmMode === "ollama" ? "text-emerald-400" : "text-amber-400"} />
            {runtime.llmMode === "ollama" ? "Ollama · local model" : "Mock model mode"}
          </div>
          <div className="flex items-center gap-2 text-[10px] text-[var(--muted)]">
            <Sparkles size={11} className="text-indigo-300" />
            Stripe {runtime.stripeMode === "simulator" ? "test simulator" : "test mode"}
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="focus-ring flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] text-[var(--muted)] transition hover:text-[var(--ink)]"
        >
          <LogOut size={12} /> Sign out
        </button>
      </div>
    </aside>
  );
}
