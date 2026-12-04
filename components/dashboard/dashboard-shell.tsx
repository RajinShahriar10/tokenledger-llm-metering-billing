"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import type { OverviewPayload } from "@/lib/types";
import type { View } from "@/components/dashboard/nav";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Topbar } from "@/components/dashboard/topbar";
import { OverviewView } from "@/components/dashboard/overview-view";
import { RequestsView } from "@/components/dashboard/requests-view";
import { KeysView } from "@/components/dashboard/keys-view";
import { BillingView } from "@/components/dashboard/billing-view";
import { PlaygroundView } from "@/components/dashboard/playground-view";
import { cn } from "@/lib/utils";

type Toast = { kind: "success" | "error"; message: string } | null;

export function DashboardShell({
  initialData,
  checkoutNotice,
}: {
  initialData: OverviewPayload;
  checkoutNotice?: string | null;
}) {
  const [data, setData] = useState<OverviewPayload>(initialData);
  const [view, setView] = useState<View>("overview");
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<Toast>(
    checkoutNotice === "success"
      ? { kind: "success", message: "Checkout complete. Your plan is active." }
      : checkoutNotice === "cancelled"
        ? { kind: "error", message: "Checkout cancelled — no changes were made." }
        : null,
  );

  const load = useCallback(
    async (tenantId: string, quiet = false) => {
      if (!quiet) setRefreshing(true);
      try {
        const response = await fetch(`/api/admin/overview?tenantId=${encodeURIComponent(tenantId)}`, {
          cache: "no-store",
        });
        if (response.status === 401) {
          window.location.href = "/";
          return;
        }
        if (!response.ok) throw new Error("Could not load the workspace.");
        setData((await response.json()) as OverviewPayload);
      } catch (error) {
        setToast({
          kind: "error",
          message: error instanceof Error ? error.message : "Could not load the workspace.",
        });
      } finally {
        setRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Keep the numbers live without hammering SQLite: refresh every 25s while the
  // tab is visible, and immediately whenever it becomes visible again.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(data.tenant.id, true);
    }, 25_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void load(data.tenant.id, true);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [data.tenant.id, load]);

  function changeTenant(tenantId: string) {
    const summary = data.tenants.find((tenant) => tenant.id === tenantId);
    if (!summary) return;
    setView("overview");
    void load(tenantId);
    setToast({ kind: "success", message: `Switched workspace to ${summary.name}.` });
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/";
  }

  return (
    <div className="flex min-h-screen">
      <Sidebar data={data} view={view} onNavigate={setView} onLogout={logout} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          data={data}
          view={view}
          refreshing={refreshing}
          onNavigate={setView}
          onTenantChange={changeTenant}
          onRefresh={() => void load(data.tenant.id)}
          onLogout={logout}
        />

        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-5 sm:px-6 sm:py-6">
          {view === "overview" ? (
            <OverviewView data={data} onNavigate={setView} />
          ) : view === "requests" ? (
            <RequestsView data={data} onRefresh={() => load(data.tenant.id, true)} />
          ) : view === "keys" ? (
            <KeysView data={data} onRefresh={() => load(data.tenant.id, true)} onToast={setToast} />
          ) : view === "billing" ? (
            <BillingView
              data={data}
              onRefresh={() => load(data.tenant.id, true)}
              onToast={setToast}
            />
          ) : (
            <PlaygroundView
              data={data}
              onRefresh={() => load(data.tenant.id, true)}
              onToast={setToast}
            />
          )}
        </main>

        <footer className="border-t border-[var(--line)] px-4 py-4 text-[10px] text-[#5b726a] sm:px-6">
          TokenLedger v1.0 · SQLite ledger · {data.runtime.llmMode === "ollama" ? "Ollama" : "Mock"}{" "}
          provider · Stripe {data.runtime.stripeMode === "simulator" ? "simulator" : "test mode"} ·
          updated {new Date(data.generatedAt).toLocaleTimeString("en-US")}
        </footer>
      </div>

      {toast ? (
        <div className="pointer-events-none fixed bottom-5 right-5 z-50 max-w-sm">
          <div
            className={cn(
              "pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs shadow-2xl backdrop-blur-xl",
              toast.kind === "success"
                ? "border-emerald-400/25 bg-emerald-950/80 text-emerald-100"
                : "border-rose-400/25 bg-rose-950/80 text-rose-100",
            )}
            role="status"
          >
            {toast.kind === "success" ? (
              <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-300" />
            ) : (
              <AlertTriangle size={15} className="mt-0.5 shrink-0 text-rose-300" />
            )}
            <span className="flex-1 leading-relaxed">{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="focus-ring rounded p-0.5 text-white/50 transition hover:text-white"
              aria-label="Dismiss"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
