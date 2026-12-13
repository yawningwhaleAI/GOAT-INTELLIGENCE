import { Suspense } from "react";
import { cohortTable, concernByProduct, conditionerProxy, distribution, engagementBySegment, funnelByChannel, DIST_DIMS, type DistDim } from "@/lib/analytics/metrics";
import { FilterBar } from "@/components/filter-bar";
import { HBars } from "@/components/charts/charts";
import { SERIES } from "@/components/charts/palette";
import { Badge, MeasureBadge, Note, PageHeader, fmtNum, fmtPct } from "@/components/ui";
import { filterOptions, loadView, type SP } from "../view";
import { Section, Tabs } from "../parts";

export const metadata = { title: "Customers & concerns" };
const DIST_LABEL: Record<DistDim, string> = { primary_concern: "Main concern", secondary_concern: "Second concern", postal_region: "Postal region", product: "Product scanned", channel: "Stock channel" };
/** Sequential single-hue scale: share -> % of the series colour mixed into white (capped at 100). */
const heat = (share: number) => Math.min(100, Math.round((share || 0) * 160));
const ENG_DIMS = ["primary_concern", "postal_region", "channel"] as const;

export default async function Customers({ searchParams }: { searchParams: Promise<SP> }) {
  const { sp, facts, all } = await loadView(searchParams);
  const dim = (DIST_DIMS as readonly string[]).includes(String(sp.dim)) ? (sp.dim as DistDim) : "primary_concern";
  const edim = (ENG_DIMS as readonly string[]).includes(String(sp.edim)) ? (sp.edim as (typeof ENG_DIMS)[number]) : "primary_concern";
  const dist = distribution(facts, dim);
  const cross = concernByProduct(facts);
  const eng = engagementBySegment(facts, edim);
  const funnel = funnelByChannel(facts);
  const cp = conditionerProxy(facts);
  const cohorts = cohortTable(facts);
  return (
    <>
      <PageHeader title="Customers & concerns" description="Who scans, what they say their hair needs, and how far they engage. All counts are of anonymous customers; no contact details are used here." />
      <Suspense><FilterBar options={filterOptions(all)} /></Suspense>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Section title="Distribution" subtitle={`n=${fmtNum(dist[0]?.den ?? 0)} ${dim === "product" || dim === "channel" ? "scans" : "customers who answered"}`}
          right={<Tabs sp={sp} param="dim" path="/dashboard/customers" options={DIST_DIMS.map((d) => ({ value: d, label: DIST_LABEL[d] }))} />}>
          {dist.length ? <HBars rows={dist.map((r) => ({ label: r.label, value: r.share, n: r.n, den: r.den }))} valueName="Share" />
            : <p className="text-[13px] text-ink-2">No answers in view.</p>}
          {dim === "postal_region" && <p className="mt-2 text-[12px] text-ink-2">From the optional pin code (first digit only). Analysts never see the pin code itself.</p>}
        </Section>
        <Section title="Engaged beyond the routine" subtitle="Expanded a step, read education or gave feedback. 95% Wilson interval in the table."
          right={<Tabs sp={sp} param="edim" path="/dashboard/customers" options={ENG_DIMS.map((d) => ({ value: d, label: DIST_LABEL[d] }))} />}>
          <HBars rows={eng.map((r) => ({ label: `${r.label}${r.preliminary ? " *" : ""}`, value: r.rate, n: r.n }))} valueName="Engaged" max={1}
            caption="* fewer than 30 customers: preliminary. Engagement is not purchase." />
        </Section>
      </div>

      <Section className="mb-6" title="Main concern by product scanned" subtitle="Row share of customers per product. Darker = larger share. Self-reported concern, not a diagnosis.">
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead className="text-left text-ink-2"><tr><th className="py-1.5 pr-3 font-medium">Product</th><th className="py-1.5 pr-3 text-right font-medium">n</th>
              {cross.concerns.map((c) => <th key={c.key} className="px-1 py-1.5 text-center font-medium">{c.label}</th>)}</tr></thead>
            <tbody>
              {cross.rows.map((r) => (
                <tr key={r.product} className="border-t border-line">
                  <td className="py-1.5 pr-3">{r.label}</td><td className="py-1.5 pr-3 text-right tabular-nums">{r.total}</td>
                  {r.cells.map((c) => (
                    <td key={c.concern} className="p-0.5">
                      <div className="rounded px-1 py-1.5 text-center tabular-nums" title={`${c.n} of ${r.total}`}
                        style={{ background: `color-mix(in oklab, ${SERIES[0]} ${heat(c.share)}%, white)`, color: heat(c.share) > 55 ? "#fff" : "#1c1b19" }}>
                        {fmtPct(c.share)}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <div className="mb-6 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Section title="Journey funnel by stock channel" subtitle="Customers reaching each step (first scan's channel).">
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead className="text-left text-ink-2"><tr><th className="py-1 pr-3 font-medium">Channel</th>{funnel[0].steps.map((s) => <th key={s.step} className="py-1 pr-3 text-right font-medium">{s.step}</th>)}<th className="py-1 text-right font-medium">Feedback (eligible)</th></tr></thead>
              <tbody className="divide-y divide-line tabular-nums">
                {funnel.map((r) => (
                  <tr key={r.key} className={r.key === "all" ? "font-medium" : ""}>
                    <td className="py-1.5 pr-3">{r.label}</td>
                    {r.steps.map((s, i) => <td key={s.step} className="py-1.5 pr-3 text-right">{fmtNum(s.n)}{i > 0 && <span className="ml-1 text-ink-3">{fmtPct(s.n / (r.n || NaN))}</span>}</td>)}
                    <td className="py-1.5 text-right">{fmtPct(r.feedbackRateEligible)} <span className="text-ink-3">of {r.eligible}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
        <Section title="Conditioner co-registration" subtitle="Shampoo customers who also scanned the conditioner" right={<MeasureBadge kind="proxy" />}>
          <p className="text-[28px] font-semibold tabular-nums">{fmtPct(cp.coRegistrationRate, 1)}</p>
          <p className="text-[12px] text-ink-2">{cp.alsoConditioner} of {cp.shampooCustomers} · 95% {fmtPct(cp.ci.low, 1)}–{fmtPct(cp.ci.high, 1)}</p>
          <ul className="mt-3 space-y-1 text-[12px]">{cp.byChannel.map((c) => <li key={c.key} className="flex justify-between"><span>{c.label}{c.preliminary && <Badge className="ml-1">n&lt;30</Badge>}</span><span className="tabular-nums">{fmtPct(c.rate, 1)} <span className="text-ink-3">n={c.n}</span></span></li>)}</ul>
          <Note className="mt-3">A scan proxy, not attach rate. Conditioner units per 100 shampoo units needs order or sell-out data. Bundles (Repair Duo) inflate it by design.</Note>
        </Section>
      </div>

      <Section title="Cohorts by month of first scan" subtitle="Engagement and feedback per cohort. Stated intent is what people say, not a purchase.">
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead className="text-left text-ink-2"><tr>{["Cohort", "Customers", "Profile", "Check-in opt-in", "Feedback rate (eligible)", "Feedback n", "Avg satisfaction", "Stated intent (+)"].map((h) => <th key={h} className="py-1 pr-3 font-medium">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line tabular-nums">
              {cohorts.map((c) => (
                <tr key={c.cohort}>
                  <td className="py-1.5 pr-3">{c.cohort}</td><td className="pr-3">{fmtNum(c.customers)}</td><td className="pr-3">{fmtPct(c.profileRate)}</td><td className="pr-3">{fmtPct(c.followUpOptIn)}</td>
                  <td className="pr-3">{c.eligible ? `${fmtPct(c.feedbackRate)} of ${c.eligible}` : "not yet eligible"}</td><td className="pr-3">{c.feedbackN}</td>
                  <td className="pr-3">{Number.isFinite(c.satisfaction) ? c.satisfaction.toFixed(2) : "—"}</td><td className="pr-3">{c.intentN ? `${fmtPct(c.positiveIntent)} (n=${c.intentN})` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  );
}
