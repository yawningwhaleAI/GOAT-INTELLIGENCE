import Link from "next/link";
import { Suspense } from "react";
import { drilldown, intentBy, SAT_DIM_LABEL, SAT_DIMS, satisfactionBy, satisfactionTrend, type SatDim, dimLabel } from "@/lib/analytics/metrics";
import { IMPROVE_LABEL, LIKED_LABEL, type ImproveArea, type Liked } from "@/lib/domain";
import { FilterBar } from "@/components/filter-bar";
import { HBars, Lines, MeanCI } from "@/components/charts/charts";
import { Badge, MeasureBadge, Note, PageHeader, fmtPct } from "@/components/ui";
import { filterOptions, loadView, withFilters, type SP } from "../view";
import { Section, Tabs } from "../parts";

export const metadata = { title: "Satisfaction" };
const STATUS = {
  insufficient: { label: "n<30", tone: "neutral" },
  investigate_lower: { label: "lower than rest · investigate", tone: "warn" },
  investigate_higher: { label: "higher than rest", tone: "info" },
  no_clear_difference: { label: "", tone: "neutral" },
} as const;

export default async function Satisfaction({ searchParams }: { searchParams: Promise<SP> }) {
  const { sp, facts, all, filters } = await loadView(searchParams);
  const dim = (SAT_DIMS as readonly string[]).includes(String(sp.dim)) ? (sp.dim as SatDim) : "product";
  const value = typeof sp.value === "string" ? sp.value : null;
  const rows = satisfactionBy(facts, dim);
  const scored = facts.feedback.filter((x) => x.satisfaction_score != null);
  const overall = scored.length ? scored.reduce((a, x) => a + x.satisfaction_score!, 0) / scored.length : undefined;
  const trend = satisfactionTrend(facts).map((t) => ({ month: t.month, mean: Number(t.mean.toFixed(2)), n: t.n }));
  const intent = intentBy(facts, "product");
  const dd = value ? drilldown(facts, dim, value) : null;
  const ddHref = (v: string) => { const q = new URLSearchParams(Object.entries(sp).filter(([k, x]) => typeof x === "string" && k !== "value") as [string, string][]); q.set("dim", dim); q.set("value", v); return `/dashboard/satisfaction?${q}#drilldown`; };

  return (
    <>
      <PageHeader title="Satisfaction" description="Self-reported experience from customers who chose to answer. Differences between groups are associations to investigate, not evidence that a product works better or worse for anyone." />
      <Suspense><FilterBar options={filterOptions(all)} /></Suspense>

      <Section className="mb-6" title="Average satisfaction (1–5) with 95% interval" subtitle={`Grey line = overall mean ${overall?.toFixed(2) ?? "—"} (n=${scored.length}). Click a row to drill down. Flags use Welch's test vs the rest of the data (p<0.05) before any correction; AI insights apply false-discovery control.`}
        right={<Tabs sp={sp} param="dim" path="/dashboard/satisfaction" options={SAT_DIMS.map((d) => ({ value: d, label: SAT_DIM_LABEL[d].replace(/ \(.*\)/, "") }))} />}>
        {rows.length ? <MeanCI overall={overall} rows={rows.map((r) => ({ label: r.label, mean: r.mean, lo: r.ciLow, hi: r.ciHigh, n: r.n, flag: STATUS[r.status].label ? (r.status === "insufficient" ? "*" : "!") : undefined, href: ddHref(r.key) }))}
          caption={<>* fewer than 30 responses. ! differs from the rest at p&lt;0.05 (see table).{dim === "perceived_improvement" && " Perceived improvement and satisfaction are both opinions from the same answer; their link is not evidence of efficacy."}</>} />
          : <p className="text-[13px] text-ink-2">No scored feedback in view.</p>}
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead className="text-left text-ink-2"><tr>{["Group", "n", "Mean", "Top-2 box", "Diff vs rest", "p", ""].map((h) => <th key={h} className="py-1 pr-3 font-medium">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line tabular-nums">{rows.map((r) => (
              <tr key={r.key}><td className="py-1.5 pr-3"><Link className="hover:underline" href={ddHref(r.key)}>{r.label}</Link></td><td className="pr-3">{r.n}</td><td className="pr-3">{r.mean.toFixed(2)}</td><td className="pr-3">{fmtPct(r.topBox)}</td>
                <td className="pr-3">{Number.isFinite(r.diffVsRest) ? (r.diffVsRest > 0 ? "+" : "") + r.diffVsRest.toFixed(2) : "—"}</td><td className="pr-3">{Number.isFinite(r.p) ? r.p.toFixed(3) : "—"}</td>
                <td>{STATUS[r.status].label && <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </Section>

      {dd && value && (
        <Section className="mb-6 scroll-mt-6" title={<span id="drilldown">Drilldown: {SAT_DIM_LABEL[dim]} = {dimLabel(dim, value)}</span>} subtitle={`${dd.n} responses (${dd.satisfaction.n} with a score) · mean ${Number.isFinite(dd.satisfaction.mean) ? dd.satisfaction.mean.toFixed(2) : "—"}`}
          right={<Link className="text-[13px] underline underline-offset-2" href={withFilters("/dashboard/feedback", filters, { dim, value })}>Read the comments</Link>}>
          <div className="grid gap-4 md:grid-cols-3">
            <div><p className="mb-1 text-[12px] font-medium text-ink-2">Complaint themes</p><ul className="space-y-0.5 text-[13px]">{dd.negativeThemes.slice(0, 6).map((t) => <li key={t.key} className="flex justify-between"><span>{t.label}</span><span className="tabular-nums">{t.n}</span></li>)}{!dd.negativeThemes.length && <li className="text-ink-3">None</li>}</ul></div>
            <div><p className="mb-1 text-[12px] font-medium text-ink-2">Liked most</p><ul className="space-y-0.5 text-[13px]">{dd.liked.slice(0, 6).map(([k, n]) => <li key={k} className="flex justify-between"><span>{LIKED_LABEL[k as Liked] ?? k}</span><span className="tabular-nums">{n}</span></li>)}</ul></div>
            <div><p className="mb-1 text-[12px] font-medium text-ink-2">Would improve</p><ul className="space-y-0.5 text-[13px]">{dd.improve.slice(0, 6).map(([k, n]) => <li key={k} className="flex justify-between"><span>{IMPROVE_LABEL[k as ImproveArea] ?? k}</span><span className="tabular-nums">{n}</span></li>)}</ul></div>
          </div>
        </Section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Monthly average satisfaction" subtitle="By month the feedback was submitted. Mix of products and channels changes over time.">
          <Lines data={trend} xKey="month" series={[{ key: "mean", name: "Average satisfaction" }]} format="score" yDomain={[1, 5]} />
        </Section>
        <Section title="Stated repurchase intent by product" subtitle="Share answering definitely/probably" right={<MeasureBadge kind="stated" />}>
          <HBars rows={intent.map((r) => ({ label: `${r.label}${r.preliminary ? " *" : ""}`, value: r.positive, n: r.n }))} valueName="Positive intent" max={1} />
          <Note className="mt-3">Stated intent is not a repeat purchase. Repeat purchase is only read from verified order data at months 6–9.</Note>
        </Section>
      </div>
    </>
  );
}
