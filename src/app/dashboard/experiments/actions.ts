"use server";
/**
 * Experiment tracker writes. Guards that keep the tracker honest:
 *  - "completed" needs a result and a conclusion, and cannot be set before the primary KPI is readable;
 *  - only one running experiment per in-product surface (also a unique index);
 *  - the reminder-holdout experiment's result comes from verified order data, so it stays tied to that programme.
 */
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { assertPermission, audit } from "@/lib/auth/session";
import { EXPERIMENT_EXECUTION, EXPERIMENT_STATUSES } from "@/lib/domain";
import { back, int, isDate, num, optStr, str } from "@/lib/dashboard/form";

const LEVELS = ["engagement", "intent", "behaviour", "incrementality", "feedback"];
const UUID = /^[0-9a-f-]{36}$/i;

function fields(f: FormData, path: string) {
  const d = {
    experiment_name: str(f, "experiment_name"), hypothesis: str(f, "hypothesis"), target_segment: str(f, "target_segment"),
    control_experience: str(f, "control_experience"), test_experience: str(f, "test_experience"), primary_kpi: str(f, "primary_kpi"),
    secondary_kpis: str(f, "secondary_kpis").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 8),
    baseline: optStr(f, "baseline"), target: optStr(f, "target"), actual_result: optStr(f, "actual_result"), conclusion: optStr(f, "conclusion"),
    next_action: optStr(f, "next_action"), start_date: optStr(f, "start_date"), end_date: optStr(f, "end_date"), readable_from: optStr(f, "readable_from"),
    measurement_level: str(f, "measurement_level"), execution: str(f, "execution"), allocation_pct: int(f, "allocation_pct") ?? 50,
    product_id: optStr(f, "product_id"),
  };
  for (const k of ["experiment_name", "hypothesis", "target_segment", "control_experience", "test_experience", "primary_kpi"] as const)
    if (!d[k]) back(path, `"${k.replace(/_/g, " ")}" is required.`, "err");
  if (!LEVELS.includes(d.measurement_level)) back(path, "Choose the measurement level of the primary KPI.", "err");
  if (!(EXPERIMENT_EXECUTION as readonly string[]).includes(d.execution)) back(path, "Choose where the experiment runs.", "err");
  for (const k of ["start_date", "end_date", "readable_from"] as const) if (d[k] && !isDate(d[k])) back(path, `${k.replace(/_/g, " ")} must be a date.`, "err");
  if (d.start_date && d.end_date && d.end_date < d.start_date) back(path, "End date is before start date.", "err");
  if (d.allocation_pct < 0 || d.allocation_pct > 100) back(path, "Allocation must be 0–100%.", "err");
  if (d.measurement_level === "behaviour" || d.measurement_level === "incrementality")
    if (!d.readable_from) back(path, "Behaviour and incrementality KPIs need a 'readable from' date (repeat purchase is read at 6–9 months).", "err");
  return d;
}

export async function createExperiment(f: FormData) {
  let s; try { s = await assertPermission("manageWork"); } catch (e) { back("/dashboard/experiments/new", (e as Error).message, "err"); }
  const d = fields(f, "/dashboard/experiments/new");
  const db = await getDb();
  const [e] = await db.query<{ id: string }>(
    `insert into experiments (experiment_name, hypothesis, target_segment, control_experience, test_experience, primary_kpi, secondary_kpis, baseline, target,
       next_action, start_date, end_date, readable_from, measurement_level, execution, allocation_pct, product_id, status, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'draft',$18) returning id`,
    [d.experiment_name, d.hypothesis, d.target_segment, d.control_experience, d.test_experience, d.primary_kpi, d.secondary_kpis, d.baseline, d.target,
      d.next_action, d.start_date, d.end_date, d.readable_from, d.measurement_level, d.execution, d.allocation_pct, d.product_id, s!.email]);
  await audit(s!, "create_experiment", e.id, { name: d.experiment_name });
  redirect(`/dashboard/experiments/${e.id}?ok=${encodeURIComponent("Experiment created as a draft.")}`);
}

export async function updateExperiment(f: FormData) {
  const id = str(f, "id");
  const path = `/dashboard/experiments/${id}`;
  if (!UUID.test(id)) back("/dashboard/experiments", "Unknown experiment.", "err");
  let s; try { s = await assertPermission("manageWork"); } catch (e) { back(path, (e as Error).message, "err"); }
  const d = fields(f, path);
  const status = str(f, "status");
  if (!(EXPERIMENT_STATUSES as readonly string[]).includes(status)) back(path, "Unknown status.", "err");
  const today = new Date().toISOString().slice(0, 10);
  if (status === "completed") {
    if (!d.actual_result || !d.conclusion) back(path, "To complete an experiment, record the result and the conclusion.", "err");
    if (d.readable_from && today < d.readable_from) back(path, `The primary KPI is not readable until ${d.readable_from}. Stop it instead, or wait.`, "err");
  }
  if (status === "running" && !d.start_date) d.start_date = today;
  const db = await getDb();
  const [cur] = await db.query<{ status: string; surface: string | null }>("select status, surface from experiments where id = $1", [id]);
  if (!cur) back("/dashboard/experiments", "Unknown experiment.", "err");
  try {
    await db.query(
      `update experiments set experiment_name=$2, hypothesis=$3, target_segment=$4, control_experience=$5, test_experience=$6, primary_kpi=$7, secondary_kpis=$8,
         baseline=$9, target=$10, actual_result=$11, conclusion=$12, next_action=$13, start_date=$14, end_date=$15, readable_from=$16,
         measurement_level=$17, execution=$18, allocation_pct=$19, product_id=$20, status=$21, updated_at=now() where id=$1`,
      [id, d.experiment_name, d.hypothesis, d.target_segment, d.control_experience, d.test_experience, d.primary_kpi, d.secondary_kpis, d.baseline, d.target,
        d.actual_result, d.conclusion, d.next_action, d.start_date, d.end_date, d.readable_from, d.measurement_level, d.execution, d.allocation_pct, d.product_id, status]);
  } catch (e) {
    if (/one_running_per_surface|unique/i.test(String((e as Error).message))) back(path, "Another experiment is already running on this in-product surface. Stop it first.", "err");
    throw e;
  }
  await audit(s!, "update_experiment", id, { from: cur.status, to: status });
  back(path, cur.status !== status ? `Saved. Status ${cur.status} → ${status}.` : "Saved.");
}

export async function addMetric(f: FormData) {
  const id = str(f, "experiment_id");
  const path = `/dashboard/experiments/${id}`;
  if (!UUID.test(id)) back("/dashboard/experiments", "Unknown experiment.", "err");
  let s; try { s = await assertPermission("manageWork"); } catch (e) { back(path, (e as Error).message, "err"); }
  const name = str(f, "metric_name"), period = str(f, "measurement_period");
  if (!name || !period) back(path, "Metric name and measurement period are required.", "err");
  const cv = num(f, "control_value"), tv = num(f, "test_value"), cn = int(f, "control_n"), tn = int(f, "test_n");
  if (cv == null && tv == null) back(path, "Enter at least one value.", "err");
  await (await getDb()).query(
    `insert into experiment_metrics (experiment_id, metric_name, control_value, test_value, control_n, test_n, measurement_period, source, note, recorded_by)
     values ($1,$2,$3,$4,$5,$6,$7,'manual_external',$8,$9)`, [id, name, cv, tv, cn, tn, period, optStr(f, "note"), s!.email]);
  await audit(s!, "add_experiment_metric", id, { name });
  back(path, "Metric recorded (manual, external source).");
}
