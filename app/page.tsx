import { isAdmin, usesDefaultPassword } from "@/lib/server/session";
import { getOverview } from "@/lib/server/analytics";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { LoginScreen } from "@/components/dashboard/login-screen";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ tenantId?: string; checkout?: string }>;
}) {
  if (!(await isAdmin())) {
    return <LoginScreen demoMode={usesDefaultPassword()} />;
  }

  const params = await searchParams;
  const overview = getOverview({ tenantId: params.tenantId });

  if (!overview) {
    return (
      <main className="grid min-h-screen place-items-center px-4">
        <div className="panel max-w-lg p-8 text-center">
          <h1 className="text-lg font-semibold">No tenants yet</h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
            The database is empty. Set <code className="mono text-[var(--accent)]">SEED_DEMO=true</code>{" "}
            and restart, or run <code className="mono text-[var(--accent)]">npm run db:reset</code> to
            seed the demo workspace.
          </p>
        </div>
      </main>
    );
  }

  return (
    <DashboardShell
      initialData={overview}
      checkoutNotice={params.checkout ?? null}
    />
  );
}
