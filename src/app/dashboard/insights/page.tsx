import Link from "next/link";
import { getDb } from "@/lib/db";
import { can, LEVEL_META, RECO_AREA_LABEL, RECO_AREAS, type MeasurementLevel } from "@/lib/domain";
import { runtimeMode } from "@/lib/mode";
import { Badge, Button, ConfidenceBadge, Note, PageHeader, fmtDate } from "@/components/ui";
import { loadView, type SP } from "../view";
import { Flash, inputCls } from "../parts";
import { insightToExperiment, insightToRecommendation, regenerateInsights, setInsightStatus } from "./actions";

export const metadata = { title: "AI insights" };

type Row = {
  id: string; title: string; observation: string; evidence: Record<string, unknown>; pattern: string; hypothesis: string; recommended_experiment: string;
  next_action: string; success_metrics: string[]; confidence: string; limitations: string; grounding: { passed?: boolean; unverified?: string[] };
  language_check: { passed?: boolean; flagged?: { phrase: string; kind: string }[] }; generator: string; status: string; generated_at: string;
  sample_size: number | null; period_start: string | null; period_end: string | null; measurement_level: MeasurementLevel | null;
  experiment_id: string | null; recommendation_id: string | null;
};
const js = <T,>(v: T | string): T => (typeof v === "string" ? JSON.parse(v) : v);

export default async function Insights({ searchParams }: { searchParams: Promise<SP> }) {
  const { sp, session } = await loadView(searchParams);
  const db = await getDb();
  const showAll = sp.show === "all";
  const rows = (await db.query<Row>(
    `select i.*, (select id from experiments e where e.source_insight_id = i.id limit 1) as experiment_id,
            (select id from recommendations r where r.source_insight_id = i.id limit 1) as recommendation_id
       from ai_insights i where i.run_id = (select run_id from ai_insights order by generated_at desc limit 1)
        ${showAll ? "" : "and i.status <> 'dismissed'"}
      order by case i.confidence when 'high' then 0 when 'medium' then 1 when 'low' then 2 else 3 end, i.generated_at`)).map((r) => ({
    ...r, evidence: js(r.evidence), grounding: js(r.grounding), language_check: js(r.language_check) }));
  const [{ runs }] = await db.query<{ runs: number }>("select count(distinct run_id)::int as runs from ai_insights");
  const canWork = can(session.role, "manageWork"), canAI = can(session.role, "runAI");
  const mode = runtimeMode();
  const layer = (label: string, text: string, tone?: string) => (
    <div><p className={`text-[11px] font-semibold uppercase tracking-[0.12em] ${tone ?? "text-ink-2"}`}>{label}</p><p className="mt-0.5 text-[14px] leading-relaxed">{text}</p></div>
  );

  return (
    <>
      <PageHeader title="AI insights"
        description="Statistics find the pattern; the narrative only explains it. Each insight separates the observed fact (numbers computed by the server) from the pattern, the hypothesis and the experiment that would test it. Nothing here is evidence that a product works."
        right={canAI && <form action={regenerateInsights}><Button size="sm">Regenerate ({mode.ai === "claude" ? "Claude" : "rules"})</Button></form>} />
      <Flash sp={sp} />
      <p className="mb-5 text-[12px] text-ink-2">
        Latest run {rows[0] ? fmtDate(rows[0].generated_at) : "—"} · {runs} run(s) stored · Narrative checks: every number must exist in the evidence, and unhedged efficacy or causal wording is rejected.
        {" "}<Link className="underline" href={showAll ? "/dashboard/insights" : "/dashboard/insights?show=all"}>{showAll ? "Hide dismissed" : "Show dismissed"}</Link>
      </p>
      <div className="space-y-4">
        {rows.map((r) => (
          <article key={r.id} id={r.id} className="scroll-mt-6 rounded-2xl border border-line bg-surface p-5">
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-semibold leading-snug">{r.title}</h2>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-2">
                  <span>n = {r.sample_size ?? "—"}</span>
                  <span>{r.period_start ? `${fmtDate(r.period_start)} – ${fmtDate(r.period_end!)}` : "period —"}</span>
                  <span>{r.generator}</span>
                  {r.status !== "new" && <Badge>{r.status}</Badge>}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {r.measurement_level && <Badge tone="info" title={LEVEL_META[r.measurement_level].caveat}>{LEVEL_META[r.measurement_level].label}</Badge>}
                <ConfidenceBadge level={r.confidence} />
                <Badge tone={r.grounding.passed ? "good" : "bad"} title={r.grounding.unverified?.join(", ")}>{r.grounding.passed ? "Numbers verified" : "Unverified numbers"}</Badge>
                <Badge tone={r.language_check.passed ? "good" : "bad"} title={r.language_check.flagged?.map((x) => x.phrase).join(", ")}>{r.language_check.passed ? "Claim language OK" : "Claim language flagged"}</Badge>
              </div>
            </header>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {layer("Observed fact", r.observation, "text-ink")}
              {layer("Pattern", r.pattern)}
              {layer("Hypothesis (unproven)", r.hypothesis)}
              {layer("Recommended experiment", r.recommended_experiment)}
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-[1fr_1fr]">
              {layer("Next action", r.next_action)}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-2">Supporting / success metrics</p>
                <ul className="mt-0.5 list-disc pl-4 text-[13px]">{r.success_metrics.map((m) => <li key={m}>{m}</li>)}</ul>
              </div>
            </div>
            <Note tone="warn" className="mt-4"><b>Limitations.</b> {r.limitations}</Note>
            <details className="mt-3 text-[12px]">
              <summary className="cursor-pointer text-ink-2">Evidence (exact numbers)</summary>
              <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-black/[0.03] p-3 text-[11px]">{JSON.stringify(r.evidence, null, 2)}</pre>
            </details>
            {canWork && (
              <footer className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
                {r.experiment_id ? <Link className="text-[13px] underline" href={`/dashboard/experiments/${r.experiment_id}`}>Open linked experiment</Link> : (
                  <form action={insightToExperiment}><input type="hidden" name="id" value={r.id} /><Button size="sm">Turn into experiment</Button></form>
                )}
                {r.recommendation_id ? <Link className="text-[13px] underline" href={`/dashboard/recommendations#${r.recommendation_id}`}>Open linked recommendation</Link> : (
                  <form action={insightToRecommendation} className="flex items-center gap-1.5">
                    <input type="hidden" name="id" value={r.id} />
                    <select name="area" aria-label="Recommendation area" className={inputCls}>{RECO_AREAS.map((a) => <option key={a} value={a}>{RECO_AREA_LABEL[a]}</option>)}</select>
                    <Button size="sm" variant="secondary">Create recommendation</Button>
                  </form>
                )}
                <span className="flex-1" />
                {r.status === "new" && <form action={setInsightStatus}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="reviewed" /><Button size="sm" variant="ghost">Mark reviewed</Button></form>}
                {r.status !== "dismissed" ? (
                  <form action={setInsightStatus}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="dismissed" /><Button size="sm" variant="ghost">Dismiss</Button></form>
                ) : <form action={setInsightStatus}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="new" /><Button size="sm" variant="ghost">Restore</Button></form>}
              </footer>
            )}
          </article>
        ))}
        {!rows.length && <p className="text-[13px] text-ink-2">No insights. {canAI ? "Use Regenerate." : ""}</p>}
      </div>
    </>
  );
}
