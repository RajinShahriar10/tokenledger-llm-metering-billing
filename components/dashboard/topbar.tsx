"use client";

import { ChevronDown, LogOut, RefreshCw } from "lucide-react";
import { VIEW_TITLES, type View } from "@/components/dashboard/nav";
import { NAV_ITEMS } from "@/components/dashboard/nav";
import type { OverviewPayload } from "@/lib/types";
import { cn } from "@/lib/utils";

export function Topbar({
  data,
  view,
  refreshing,
  onNavigate,
  onTenantChange,
  onRefresh,
  onLogout,
}: {
  data: OverviewPayload;
  view: View;
  refreshing: boolean;
  onNavigate: (view: View) => void;
  onTenantChange: (tenantId: string) => void;
  onRefresh: () => void;
  onLogout: () => void;
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[#050807]/85 backdrop-blur-xl">
      <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.14em] text-[#5b726a]">
            <span className="hidden sm:inline">Console</span>
            <span className="hidden sm:inline">/</span>
            <span className="truncate text-[var(--muted)]">{VIEW_TITLES[view]}</span>
          </div>
          <h2 className="truncate text-sm font-semibold sm:hidden">{VIEW_TITLES[view]}</h2>
        </div>

        <div className="flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-white/[0.02] pl-2.5">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <select
            aria-label="Select tenant"
            value={data.tenant.id}
            onChange={(event) => onTenantChange(event.target.value)}
            className="h-8 max-w-[150px] cursor-pointer appearance-none bg-transparent pr-1 text-xs text-[var(--ink)] focus:outline-none sm:max-w-[210px]"
          >
            {data.tenants.map((tenant) => (
              <option key={tenant.id} value={tenant.id}>
                {tenant.name} · {tenant.planName}
              </option>
            ))}
          </select>
          <ChevronDown size={13} className="mr-2 text-[var(--muted)]" />
        </div>

        <span className="hidden items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/[0.06] px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.1em] text-emerald-300 sm:flex">
          <i className="live-dot" /> Live
        </span>

        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh data"
          className="focus-ring grid h-8 w-8 place-items-center rounded-lg border border-[var(--line)] bg-white/[0.02] text-[var(--muted)] transition hover:text-[var(--ink)]"
        >
          <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />
        </button>

        <div className="hidden h-8 w-8 place-items-center rounded-full border border-[var(--line)] bg-emerald-400/10 text-[10px] font-semibold text-emerald-300 sm:grid">
          AD
        </div>

        <button
          type="button"
          onClick={onLogout}
          aria-label="Sign out"
          className="focus-ring grid h-8 w-8 place-items-center rounded-lg text-[var(--muted)] transition hover:text-[var(--ink)] lg:hidden"
        >
          <LogOut size={14} />
        </button>
      </div>

      <div className="flex gap-1 overflow-x-auto px-3 pb-2 lg:hidden">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] transition",
                view === item.id
                  ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                  : "border-[var(--line)] text-[var(--muted)]",
              )}
            >
              <Icon size={12} />
              {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
}
