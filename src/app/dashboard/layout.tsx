import { Suspense } from "react";
import { getSession } from "@/lib/auth/session";
import { can } from "@/lib/domain";
import { runtimeMode } from "@/lib/mode";
import { getDb } from "@/lib/db";
import { Wordmark } from "@/components/ui";
import { logout } from "@/app/login/actions";
import { Nav, type NavItem } from "./nav";

export const dynamic = "force-dynamic";
export const metadata = { title: { default: "Dashboard", template: "%s · GOAT Intelligence" } };

const ROLE_LABEL = { admin: "Admin", analyst: "Growth analyst", viewer: "Viewer (aggregates only)" } as const;

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession(); // pages enforce access; here only to shape navigation
  const mode = runtimeMode();
  const db = await getDb();
  const mix = await db.query<{ data_source: string; n: number }>("select data_source, count(*)::int as n from customers group by data_source");
  const n = (k: string) => mix.find((m) => m.data_source === k)?.n ?? 0;
  const items: NavItem[] = [
    { href: "/dashboard", label: "Overview", group: "Measure" },
    { href: "/dashboard/measurement", label: "Measurement & holdout", group: "Measure" },
    { href: "/dashboard/customers", label: "Customers & concerns", group: "Understand" },
    { href: "/dashboard/satisfaction", label: "Satisfaction", group: "Understand" },
    { href: "/dashboard/feedback", label: "Feedback themes", group: "Understand" },
    { href: "/dashboard/insights", label: "AI insights", group: "Decide" },
    { href: "/dashboard/experiments", label: "Experiments", group: "Decide" },
    { href: "/dashboard/recommendations", label: "Recommendations", group: "Decide" },
    { href: "/dashboard/copilot", label: "Growth copilot", group: "Decide" },
    ...(s && can(s.role, "manageContent") ? [{ href: "/dashboard/content", label: "Routine content", group: "Admin" }] : []),
    ...(s && can(s.role, "managePrivacy") ? [{ href: "/dashboard/privacy", label: "Privacy operations", group: "Admin" }] : []),
    { href: "/dashboard/definitions", label: "Metric definitions", group: "Reference" },
  ];
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[232px_1fr]">
      <aside className="border-b border-line bg-surface lg:border-b-0 lg:border-r">
        <div className="px-3 py-4 lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto">
        <div className="px-3"><Wordmark sub="Intelligence" className="text-[15px]" /></div>
        <div className="mt-6"><Suspense><Nav items={items} /></Suspense></div>
        {s && (
          <div className="mt-8 border-t border-line px-3 pt-4 text-[12px]">
            <p className="font-medium text-ink">{s.name}</p>
            <p className="text-ink-2">{ROLE_LABEL[s.role]}</p>
            <form action={logout}><button className="mt-2 text-ink-2 underline underline-offset-2">Sign out</button></form>
          </div>
        )}
        </div>
      </aside>
      <div className="min-w-0">
        {mode.dataMode === "demo" && (
          <div className="border-b border-warn/20 bg-warn-soft px-6 py-2 text-[12px] text-warn">
            <span className="font-semibold tracking-wide">DEMO DATA — SIMULATED CUSTOMER RECORDS.</span>{" "}
            {n("synthetic").toLocaleString("en-IN")} synthetic customers{n("demo_entry") ? `, ${n("demo_entry")} demo entries` : ""}{n("live") ? `, ${n("live")} live` : ""}.
            Filter by &ldquo;Data&rdquo; to separate them. AI: {mode.ai === "claude" ? "Claude" : "rules fallback (no API key)"} · Messaging: not connected.
          </div>
        )}
        <main className="mx-auto max-w-[1180px] px-6 py-8">{children}</main>
      </div>
    </div>
  );
}
