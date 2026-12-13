import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { can, EXECUTION_LABEL, LEVEL_META, type MeasurementLevel } from "@/lib/domain";
import { experimentReadout } from "@/lib/analytics/metrics";
import { holdoutReadout } from "@/lib/analytics/measurement";
import { Badge, Button, ConfidenceBadge, Note, PageHeader, fmtDate, fmtNum, fmtPct, ymd } from "@/components/ui";
import { loadMeasurementView, loadView, type SP } from "../../view";
import { Field, Flash, Section, inputCls } from "../../parts";
import { ExperimentForm, type ExperimentRow } from "../form";
import { addMetric, updateExperiment } from "../actions";

export const metadata = { title: "Experiment" };

export default async function ExperimentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const { id } = await params;
  const { sp, session, facts, filters } = await loadView(searchParams);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await getDb();
  const [e] = await db.query<ExperimentRow>("select * from experiments where id = $1", [id]);
  if (!e) notFound();
  const metrics = await db.query<{ id: string; metric_name: string; control_value: string | null; test_value: string | null; control_n: number | null; test_n: number | null; measurement_period: string; source: string; note: string | null; recorded_by: string; recorded_at: string }>(
    "select * from experiment_metrics where experiment_id = $1 order by recorded_at", [id]);
  const [insight] = e.source_insight_id ? await db.query<{ id: string; title: string; observation: string; confidence: string }>("select id, title, observation, confidence from ai_insights where id = $1", [e.source_insight_id]) : [];
  const [isHoldout] = await db.query("select 1 from reminder_programmes where experiment_id = $1", [id]);
  const canWork = can(session.role, "manageWork");
  const today = new Date().toISOString().slice(0, 10);
  const readable = !e.readable_from || ymd(e.readable_from) <= today;
  const live = e.surface === "routine_conditioner_education" ? experimentReadout(facts, id) : null;
  const h = isHoldout ? holdoutReadout(await loadMeasurementView(filters, facts), facts.asOf) : null;
  const level = e.measurement_level as MeasurementLevel | null;

  return (
    <>
      <p className="mb-2 text-[12px]"><Link className="text-ink-2 underline" href="/dashboard/experiments">← Experiments</Link></p>
      <PageHeader title={e.experiment_name}
        description={<span className="flex flex-wrap items-center gap-2"><Badge>{e.status}</Badge>{level && <Badge tone="info">{LEVEL_META[level].label}</Badge>}<span>{EXECUTION_LABEL[e.execution as keyof typeof EXECUTION_LABEL]}</span><span>· owner {e.created_by}</span></span>} />
      <Flash sp={sp} />
      {!readable && <Note tone="warn" className="mb-4">The primary KPI ({e.primary_kpi}) is not readable until {fmtDate(e.readable_from!)}. Until then report only delivery, engagement and feedback; the experiment cannot be marked completed.</Note>}
      {insight && (
        <Note className="mb-4">From insight <Link className="underline" href={`/dashboard/insights?show=all#${insight.id}`}>{insight.title}</Link> <ConfidenceBadge level={insight.confidence} />: {insight.observation}</Note>
      )}

      {live && (
        <Section className="mb-4" title="Live readout (randomised in this app)" subtitle={`Exposed customers by arm. Later conditioner scan within ${live.windowDays} days is an engagement proxy, not a purchase.`} right={<ConfidenceBadge level={live.confidence} />}>
          <table className="w-full text-[13px] tabular-nums">
            <thead className="text-left text-[12px] text-ink-2"><tr><th className="py-1 font-medium">Arm</th><th className="font-medium">Exposed</th><th className="font-medium">Opened conditioner info</th><th className="font-medium">Past {live.windowDays}-day window</th><th className="font-medium">Later scanned conditioner</th></tr></thead>
            <tbody className="divide-y divide-line">{(["control", "test"] as const).map((a) => (
              <tr key={a}><td className="py-1.5 capitalize">{a}</td><td>{fmtNum(live[a].exposed)}</td><td>{fmtNum(live[a].infoViewed)} ({fmtPct(live[a].infoViewed / (live[a].exposed || NaN), 1)})</td><td>{fmtNum(live[a].matured)}</td><td>{fmtNum(live[a].converted)} ({fmtPct(live[a].converted / (live[a].matured || NaN), 1)})</td></tr>
            ))}</tbody>
          </table>
          <div className="mt-3 grid gap-3 text-[12px] md:grid-cols-2">
            {live.infoView && <p>Info view: test − control = <b>{fmtPct(live.infoView.diff, 1)}</b> (95% {fmtPct(live.infoView.ciLow, 1)} to {fmtPct(live.infoView.ciHigh, 1)}), p={live.infoView.p.toFixed(4)}</p>}
            {live.conditionerCoRegistration && <p>Later conditioner scan: test − control = <b>{fmtPct(live.conditionerCoRegistration.diff, 1)}</b> (95% {fmtPct(live.conditionerCoRegistration.ciLow, 1)} to {fmtPct(live.conditionerCoRegistration.ciHigh, 1)}), p={live.conditionerCoRegistration.p.toFixed(3)}</p>}
          </div>
        </Section>
      )}
      {h && (
        <Section className="mb-4" title="Reminder holdout status" subtitle="Linked to the reorder-reminder programme." right={<Link className="text-[13px] underline" href="/dashboard/measurement">Full readout</Link>}>
          <p className="text-[13px]">Assigned {h.arms.reminder.assigned} reminder / {h.arms.holdout.assigned} holdout · {fmtNum(h.power.maturedPerArm)} of {fmtNum(h.power.neededPerArm)} per arm matured · holdout leakage {h.arms.holdout.leakage}.</p>
          <p className="mt-1 text-[13px] text-ink-2">{h.outcome ? `Repeat ${fmtPct(h.outcome.reminderRate, 1)} vs ${fmtPct(h.outcome.holdoutRate, 1)} (p=${h.outcome.p.toFixed(3)}).` : h.outcomeReason}</p>
        </Section>
      )}

      <Section className="mb-4" title="Design, result and decision">
        <ExperimentForm e={e} action={updateExperiment} disabled={!canWork} />
      </Section>

      <Section title="Recorded metrics" subtitle="Manual entries from external sources (listing analytics, platform reports). Each keeps its period and n.">
        {metrics.length ? (
          <table className="mb-4 w-full text-[12px] tabular-nums">
            <thead className="text-left text-ink-2"><tr>{["Metric", "Control", "Treatment", "n (C / T)", "Period", "Source", "By"].map((x) => <th key={x} className="py-1 font-medium">{x}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{metrics.map((m) => (
              <tr key={m.id}><td className="py-1.5">{m.metric_name}{m.note && <p className="text-ink-3">{m.note}</p>}</td><td>{m.control_value ?? "—"}</td><td>{m.test_value ?? "—"}</td><td>{m.control_n ?? "—"} / {m.test_n ?? "—"}</td><td>{m.measurement_period}</td><td>{m.source}</td><td>{m.recorded_by}</td></tr>
            ))}</tbody>
          </table>
        ) : <p className="mb-4 text-[13px] text-ink-2">No metrics recorded.</p>}
        {canWork && (
          <form action={addMetric} className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <input type="hidden" name="experiment_id" value={id} />
            <Field label="Metric"><input name="metric_name" required className={inputCls} /></Field>
            <Field label="Period"><input name="measurement_period" required placeholder="2026-11-01 to 2026-12-15" className={inputCls} /></Field>
            <Field label="Control value"><input name="control_value" inputMode="decimal" className={inputCls} /></Field>
            <Field label="Treatment value"><input name="test_value" inputMode="decimal" className={inputCls} /></Field>
            <Field label="Control n"><input name="control_n" type="number" min={0} className={inputCls} /></Field>
            <Field label="Treatment n"><input name="test_n" type="number" min={0} className={inputCls} /></Field>
            <Field label="Note"><input name="note" maxLength={300} className={inputCls} /></Field>
            <div className="self-end"><Button size="sm" variant="secondary">Record metric</Button></div>
          </form>
        )}
      </Section>
    </>
  );
}
