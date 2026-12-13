import { LEVEL_META, MEASUREMENT_LEVELS } from "@/lib/domain";
import { FDR_Q, MIN_N } from "@/lib/analytics/stats";
import { CONVERSION_WINDOW_DAYS, FEEDBACK_ELIGIBLE_DAYS } from "@/lib/analytics/metrics";
import { MEASURE_META, MeasureBadge, Note, PageHeader, type MeasureKind } from "@/components/ui";
import { loadView, type SP } from "../view";
import { Section } from "../parts";

export const metadata = { title: "Metric definitions" };

const METRICS: { name: string; level: string; kind: MeasureKind; def: string; not: string }[] = [
  { name: "QR-tagged units shipped", level: "Exposure", kind: "measured", def: "Units dispatched with a QR code, entered from warehouse records per QR campaign.", not: "Not sales or sell-through; units may sit in dark stores." },
  { name: "Scans per unit shipped", level: "Exposure", kind: "measured", def: "Unique customer-product scans ÷ QR-tagged units shipped.", not: "Not a purchase rate. Several people may share one pack." },
  { name: "Unique scanning customers", level: "Engagement", kind: "measured", def: "Anonymous customers who confirmed 18+ and agreed to the personalisation notice.", not: "Not buyers: someone may scan a pack they did not buy." },
  { name: "Profile completion", level: "Engagement", kind: "measured", def: "Customers who gave a main hair concern ÷ unique scanning customers.", not: "" },
  { name: "Check-in / marketing opt-in", level: "Engagement", kind: "measured", def: "Customers with a granted consent (ever) ÷ unique scanning customers. Marketing reminders are offered from the programme launch date.", not: "Not a measure of loyalty." },
  { name: "Feedback rate", level: "Engagement", kind: "measured", def: `Customers who gave feedback ÷ customers whose first scan was at least ${FEEDBACK_ELIGIBLE_DAYS} days ago.`, not: "Respondents are self-selected." },
  { name: "Engaged beyond the routine", level: "Engagement", kind: "measured", def: "Customers who expanded a routine step, read an education tip, opened conditioner info or gave feedback.", not: "Not purchase intent." },
  { name: "Reminder click-through", level: "Intent", kind: "measured", def: "Reminder-arm customers who clicked a delivered reminder ÷ those with a delivered reminder. Reported from Day 90.", not: "A click is not an order." },
  { name: "Conditioner co-registration", level: "Engagement", kind: "proxy", def: "Shampoo-scanning customers who also scanned the conditioner.", not: "Not attach rate (conditioner units per 100 shampoo units), which needs order or sell-out data." },
  { name: "Average satisfaction", level: "Feedback", kind: "stated", def: "Mean of 1–5 scores with a 95% t-interval. Top-2 box = share scoring 4 or 5.", not: "Not evidence of efficacy; respondents chose to answer." },
  { name: "Stated repurchase intent", level: "Feedback", kind: "stated", def: "Share answering 'definitely' or 'probably' would buy again.", not: "Never reported as repeat purchase." },
  { name: "Verified repeat purchase", level: "Behaviour", kind: "needs_integration", def: "Repeat orders from per-arm platform coupon reports, an order integration or GOAT's D2C order system, read at months 6–9.", not: "Never inferred from scans, clicks or stated intent." },
  { name: "Reminder incrementality", level: "Incrementality", kind: "needs_integration", def: "Repeat rate in the reminder arm minus the randomised no-reminder holdout, intention-to-treat, with a 95% interval.", not: "Scanners vs non-scanners is never used: they are self-selected." },
];

export default async function Definitions({ searchParams }: { searchParams: Promise<SP> }) {
  await loadView(searchParams);
  return (
    <>
      <PageHeader title="Metric definitions" description="What every number means, and what it does not. Each metric is tagged with its measurement level and how it was obtained." />
      <Section className="mb-6" title={<span id="ladder">The measurement ladder</span>} subtitle="Questions move up the ladder only as the data to answer them exists.">
        <ol className="space-y-3">{MEASUREMENT_LEVELS.map((l, i) => (
          <li key={l} className="grid gap-1 md:grid-cols-[200px_1fr]">
            <p className="text-[14px] font-semibold">{i + 1}. {LEVEL_META[l].label}</p>
            <p className="text-[13px]">{LEVEL_META[l].what}. <span className="text-ink-2">{LEVEL_META[l].caveat}</span></p>
          </li>
        ))}</ol>
        <Note className="mt-4">
          <b>Staged reporting.</b> Days 0–89 after launch: engagement and feedback only. From Day 90: intent signals (reminder clicks, deeper routine engagement). Months 6–9: repeat purchase, from verified order data only. In-product experiments randomised by this app follow their own pre-declared &ldquo;readable from&rdquo; date.
        </Note>
      </Section>
      <Section className="mb-6" title="Metrics">
        <table className="w-full text-[13px]">
          <thead className="text-left text-[12px] text-ink-2"><tr><th className="py-1.5 pr-3 font-medium">Metric</th><th className="pr-3 font-medium">Level</th><th className="pr-3 font-medium">Type</th><th className="pr-3 font-medium">Definition</th><th className="font-medium">What it is not</th></tr></thead>
          <tbody className="divide-y divide-line">{METRICS.map((m) => (
            <tr key={m.name} className="align-top"><td className="py-2 pr-3 font-medium">{m.name}</td><td className="pr-3">{m.level}</td><td className="pr-3"><MeasureBadge kind={m.kind} /></td><td className="pr-3">{m.def}</td><td className="text-ink-2">{m.not || "—"}</td></tr>
          ))}</tbody>
        </table>
        <ul className="mt-4 grid gap-2 text-[12px] md:grid-cols-4">{(Object.keys(MEASURE_META) as MeasureKind[]).map((k) => <li key={k}><MeasureBadge kind={k} /> <span className="text-ink-2">{MEASURE_META[k].help}</span></li>)}</ul>
      </Section>
      <Section title="Statistics used">
        <ul className="list-disc space-y-1.5 pl-5 text-[13px]">
          <li>Groups with fewer than {MIN_N} responses are marked preliminary and never produce a confident insight.</li>
          <li>Satisfaction differences: Welch&apos;s t-test, segment vs the rest. Proportions: two-proportion z-test; intervals: Wilson (single rate) and normal-approximation (difference).</li>
          <li>Multiple comparisons: Benjamini–Hochberg at q = {FDR_Q}, run separately for a pre-declared confirmatory family (product, main concern, ease of use, time using, channel) and an exploratory family (second concern, postal region; confidence capped at low).</li>
          <li>&ldquo;Early signal&rdquo; insights: confirmatory comparisons with p &lt; 0.01 that miss the false-discovery threshold. Labelled not yet significant; for watching, not acting.</li>
          <li>Holdout: deterministic hash bucket per customer and programme; sample-ratio check (flag at p &lt; 0.01); sample size per arm for the baseline → target lift at α 0.05 and 80% power.</li>
          <li>In-product experiment: later conditioner scan within {CONVERSION_WINDOW_DAYS} days of exposure (an engagement proxy, not a purchase).</li>
        </ul>
      </Section>
    </>
  );
}
