"use server";
/** Insight workflow: regenerate, review/dismiss, and convert into a tracked experiment or recommendation. */
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { assertPermission, audit } from "@/lib/auth/session";
import { generateInsights } from "@/lib/ai/insights";
import { claudeEnabled, narrativesWithClaude } from "@/lib/ai/claude";
import { RECO_AREAS } from "@/lib/domain";
import { back, str } from "@/lib/dashboard/form";

const PAGE = "/dashboard/insights";
const guard = async (p: Parameters<typeof assertPermission>[0]) => {
  try { return await assertPermission(p); } catch (e) { back(PAGE, (e as Error).message, "err"); }
};
const UUID = /^[0-9a-f-]{36}$/i;

type InsightRow = { id: string; title: string; observation: string; pattern: string; hypothesis: string; recommended_experiment: string; next_action: string;
  success_metrics: string[]; measurement_level: string | null; sample_size: number | null; period_start: string | null; period_end: string | null; confidence: string };
async function insight(id: string) {
  if (!UUID.test(id)) return null;
  const [r] = await (await getDb()).query<InsightRow>("select * from ai_insights where id = $1", [id]);
  return r ?? null;
}

export async function regenerateInsights() {
  const s = (await guard("runAI"))!;
  const r = await generateInsights(await getDb(), { narrator: claudeEnabled() ? narrativesWithClaude : undefined });
  await audit(s, "generate_insights", "ai_insights", { count: r.count, generator: r.generator, replaced: r.replaced });
  back(PAGE, `Generated ${r.count} insights with ${r.generator}.${r.replaced ? ` ${r.replaced} Claude narrative(s) failed a check and were replaced by rules.` : ""}${r.note ? ` ${r.note}` : ""}`);
}

export async function setInsightStatus(f: FormData) {
  const s = (await guard("manageWork"))!;
  const id = str(f, "id"), status = str(f, "status");
  if (!UUID.test(id) || !["new", "reviewed", "dismissed"].includes(status)) back(PAGE, "Invalid request.", "err");
  await (await getDb()).query("update ai_insights set status = $2 where id = $1", [id, status]);
  await audit(s, "insight_status", id, { status });
  back(PAGE, `Insight marked ${status}.`);
}

/** Creates a DRAFT experiment pre-filled from the insight's four layers; the analyst completes it before running. */
export async function insightToExperiment(f: FormData) {
  const s = (await guard("manageWork"))!;
  const i = await insight(str(f, "id"));
  if (!i) back(PAGE, "Insight not found.", "err");
  const db = await getDb();
  const level = i.measurement_level && i.measurement_level !== "exposure" ? i.measurement_level : "engagement";
  const [e] = await db.query<{ id: string }>(
    `insert into experiments (experiment_name, hypothesis, target_segment, control_experience, test_experience, primary_kpi, secondary_kpis,
       baseline, target, status, next_action, created_by, source_insight_id, measurement_level, execution)
     values ($1,$2,$3,$4,$5,$6,$7,$8,null,'draft',$9,$10,$11,$12,'other') returning id`,
    [`Test: ${i.title}`.slice(0, 200), i.hypothesis, "To define (from the insight's segment)", "Current experience (control)", i.recommended_experiment,
      i.success_metrics[0] ?? "To define", i.success_metrics.slice(1), `See insight: ${i.observation}`.slice(0, 500), i.next_action, s.email, i.id, level]);
  await db.query("update ai_insights set status = 'converted' where id = $1", [i.id]);
  await audit(s, "insight_to_experiment", i.id, { experiment_id: e.id });
  redirect(`/dashboard/experiments/${e.id}?ok=${encodeURIComponent("Draft experiment created from the insight. Complete segment, control, KPI target and dates before starting.")}`);
}

export async function insightToRecommendation(f: FormData) {
  const s = (await guard("manageWork"))!;
  const i = await insight(str(f, "id"));
  if (!i) back(PAGE, "Insight not found.", "err");
  const area = str(f, "area");
  if (!(RECO_AREAS as readonly string[]).includes(area)) back(PAGE, "Choose an area.", "err");
  const db = await getDb();
  const [r] = await db.query<{ id: string }>(
    `insert into recommendations (title, description, area, priority, status, source_insight_id, evidence_summary, created_by)
     values ($1,$2,$3,$4,'new',$5,$6,$7) returning id`,
    [i.title.slice(0, 200), `${i.next_action}\n\nHypothesis: ${i.hypothesis}`, area, i.confidence === "high" ? "high" : i.confidence === "medium" ? "medium" : "low", i.id,
      `${i.observation} (n=${i.sample_size ?? "?"}, ${i.period_start ?? "?"} to ${i.period_end ?? "?"}, confidence ${i.confidence})`, s.email]);
  await db.query(`insert into recommendation_history (recommendation_id, from_status, to_status, note, changed_by) values ($1, null, 'new', 'Created from insight', $2)`, [r.id, s.email]);
  await db.query("update ai_insights set status = 'converted' where id = $1", [i.id]);
  await audit(s, "insight_to_recommendation", i.id, { recommendation_id: r.id });
  redirect(`/dashboard/recommendations?ok=${encodeURIComponent("Recommendation created from the insight.")}#${r.id}`);
}
