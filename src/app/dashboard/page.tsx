import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/lib/db";
import { measurementLadder } from "@/lib/analytics/measurement";
import { dataSourceMix, distribution, overview, weeklySeries } from "@/lib/analytics/metrics";
import { describeFilters } from "@/lib/analytics/filters";
import { LEVEL_META, type MeasurementLevel } from "@/lib/domain";
import { FilterBar } from "@/components/filter-bar";
import { HBars, Lines } from "@/components/charts/charts";
import { Badge, ConfidenceBadge, PageHeader, Stat, fmtDate, fmtNum, fmtPct } from "@/components/ui";
import { filterOptions, loadMeasurementView, loadView, withFilters, type SP } from "./view";
import { ClockBanner, LevelCard, Section } from "./parts";

export const metadata = { title: "Overview" };

export default async function Overview({ searchParams }: { searchParams: Promise<SP> }) {
  const { facts, all, filters } = await loadView(searchParams);
  const m = await loadMeasurementView(filters, facts);
  const { clock, levels } = measurementLadder(facts, m);
  const o = overview(facts);
  const mix = dataSourceMix(facts);
  const db = await getDb();
  const insights = await db.query<{ id: string; title: string; confidence: string; measurement_level: MeasurementLevel | null; sample_size: number | null; status: string }>(
    `select id, title, confidence, measurement_level, sample_size, status from ai_insights
      where run_id = (select run_id from ai_insights order by generated_at desc limit 1) and status <> 'dismissed'
      order by case confidence when 'high' then 0 when 'medium' then 1 when 'low' then 2 else 3 end, generated_at limit 4`);
  return (
    <>
      <PageHeader title="Overview"
        description={<>What GOAT can and cannot conclude today. {o.window ? <>Data {fmtDate(o.window.from)} – {fmtDate(o.window.to)}.</> : "No data in view."} Filters: {describeFilters(filters)}.</>} />
      <Suspense><FilterBar options={filterOptions(all)} /></Suspense>
      <ClockBanner clock={clock} />

      <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-[0.12em] text-ink-2">Measurement ladder</h2>
      <div className="mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {levels.map((l) => <LevelCard key={l.level} level={l} compact />)}
      </div>

      <div className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="QR scans" value={fmtNum(o.scans)} sub={`${fmtNum(o.customers)} unique customers`} kind="measured" />
        <Stat label="Completed concern profile" value={fmtPct(o.profileRate.value)} sub={`${o.profileRate.num} of ${o.profileRate.den}`} kind="measured" href={withFilters("/dashboard/customers", filters)} />
        <Stat label="Average satisfaction" value={Number.isFinite(o.satisfaction.mean) ? o.satisfaction.mean.toFixed(2) : "—"}
          sub={Number.isFinite(o.satisfaction.mean) ? `95% ${o.satisfaction.ciLow.toFixed(2)}–${o.satisfaction.ciHigh.toFixed(2)} · n=${o.satisfaction.n}` : "No scores"} kind="stated" href={withFilters("/dashboard/satisfaction", filters)} />
        <Stat label="Feedback rate (21+ days after scan)" value={fmtPct(o.feedbackRate.value)} sub={`${o.feedbackRate.num} of ${o.feedbackRate.den} eligible customers`} kind="measured" href={withFilters("/dashboard/feedback", filters)} />
      </div>

      <div className="mb-8 grid gap-4 lg:grid-cols-2">
        <Section title="Scans and feedback per week" subtitle="Engagement activity. Not sales.">
          <Lines data={weeklySeries(facts)} xKey="week" series={[{ key: "scans", name: "Scans" }, { key: "feedback", name: "Feedback responses" }]} />
        </Section>
        <Section title="Main hair concern" subtitle={`Share of customers who answered (n=${o.profileRate.num})`}>
          <HBars rows={distribution(facts, "primary_concern").map((r) => ({ label: r.label, value: r.share, n: r.n, den: r.den }))} valueName="Share" />
        </Section>
      </div>

      <Section title="Latest evidence-backed insights" subtitle="Each shows its sample, period and limits. Open one to turn it into an experiment."
        right={<Link className="text-[13px] underline underline-offset-2" href="/dashboard/insights">All insights</Link>}>
        {insights.length ? (
          <ul className="divide-y divide-line">
            {insights.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <Link href={`/dashboard/insights#${i.id}`} className="text-[14px] hover:underline">{i.title}</Link>
                <span className="flex items-center gap-2">
                  {i.measurement_level && <Badge>{LEVEL_META[i.measurement_level].label}</Badge>}
                  {i.sample_size != null && <span className="text-[12px] text-ink-2">n={i.sample_size}</span>}
                  <ConfidenceBadge level={i.confidence} />
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="text-[13px] text-ink-2">No insights yet.</p>}
      </Section>
      <p className="mt-6 text-[12px] text-ink-3">Customers in view: {mix.synthetic} synthetic · {mix.demo_entry} demo entries · {mix.live} live.</p>
    </>
  );
}
