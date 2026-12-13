/** Shared experiment form (create + edit). Every field the growth decision workflow needs. */
import { CATALOG } from "@/content/catalog";
import { EXECUTION_LABEL, EXPERIMENT_EXECUTION, EXPERIMENT_STATUSES, LEVEL_META } from "@/lib/domain";
import { Button, ymd } from "@/components/ui";
import { Field, inputCls } from "../parts";

export type ExperimentRow = {
  id: string; experiment_name: string; hypothesis: string; target_segment: string; control_experience: string; test_experience: string;
  primary_kpi: string; secondary_kpis: string[]; baseline: string | null; target: string | null; actual_result: string | null; conclusion: string | null;
  next_action: string | null; start_date: string | null; end_date: string | null; readable_from: string | null; measurement_level: string | null;
  execution: string; allocation_pct: number; product_id: string | null; status: string; surface: string | null; source_insight_id: string | null;
  created_by: string; updated_at: string;
};
const LEVELS = ["engagement", "intent", "behaviour", "incrementality", "feedback"] as const;
const area = `${inputCls} h-auto min-h-[64px] py-2`;

export function ExperimentForm({ e, action, disabled }: { e?: Partial<ExperimentRow>; action: (f: FormData) => Promise<void>; disabled?: boolean }) {
  return (
    <form action={action} className="space-y-4">
      {e?.id && <input type="hidden" name="id" value={e.id} />}
      <fieldset disabled={disabled} className="space-y-4">
        <div className="grid gap-3 md:grid-cols-[2fr_1fr_1fr]">
          <Field label="Name"><input name="experiment_name" required defaultValue={e?.experiment_name} className={inputCls} /></Field>
          <Field label="Status">
            {e?.id ? <select name="status" defaultValue={e.status} className={inputCls}>{EXPERIMENT_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
              : <input disabled value="draft" className={inputCls} />}
          </Field>
          <Field label="Product (optional)"><select name="product_id" defaultValue={e?.product_id ?? ""} className={inputCls}><option value="">—</option>{CATALOG.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        </div>
        <Field label="Hypothesis" hint="If we change X for segment Y, metric Z will move, because…"><textarea name="hypothesis" required defaultValue={e?.hypothesis} className={area} /></Field>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Target segment"><textarea name="target_segment" required defaultValue={e?.target_segment} className={area} /></Field>
          <Field label="Control"><textarea name="control_experience" required defaultValue={e?.control_experience} className={area} /></Field>
          <Field label="Treatment"><textarea name="test_experience" required defaultValue={e?.test_experience} className={area} /></Field>
        </div>
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="Primary KPI"><input name="primary_kpi" required defaultValue={e?.primary_kpi} className={inputCls} /></Field>
          <Field label="KPI measurement level" hint={e?.measurement_level ? LEVEL_META[e.measurement_level as (typeof LEVELS)[number]]?.caveat : undefined}>
            <select name="measurement_level" defaultValue={e?.measurement_level ?? "engagement"} className={inputCls}>{LEVELS.map((l) => <option key={l} value={l}>{LEVEL_META[l].label}</option>)}</select>
          </Field>
          <Field label="Baseline"><input name="baseline" defaultValue={e?.baseline ?? ""} className={inputCls} /></Field>
          <Field label="Target"><input name="target" defaultValue={e?.target ?? ""} className={inputCls} /></Field>
        </div>
        <Field label="Secondary KPIs (one per line)"><textarea name="secondary_kpis" defaultValue={(e?.secondary_kpis ?? []).join("\n")} className={area} /></Field>
        <div className="grid gap-3 md:grid-cols-5">
          <Field label="Runs in"><select name="execution" defaultValue={e?.execution ?? "in_product"} className={inputCls}>{EXPERIMENT_EXECUTION.map((x) => <option key={x} value={x}>{EXECUTION_LABEL[x]}</option>)}</select></Field>
          <Field label="Treatment share (%)"><input type="number" name="allocation_pct" min={0} max={100} defaultValue={e?.allocation_pct ?? 50} className={inputCls} /></Field>
          <Field label="Start"><input type="date" name="start_date" defaultValue={ymd(e?.start_date)} className={inputCls} /></Field>
          <Field label="End"><input type="date" name="end_date" defaultValue={ymd(e?.end_date)} className={inputCls} /></Field>
          <Field label="KPI readable from" hint="Required for behaviour / incrementality"><input type="date" name="readable_from" defaultValue={ymd(e?.readable_from)} className={inputCls} /></Field>
        </div>
        {e?.id && (
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="Result" hint="Numbers with n and period"><textarea name="actual_result" defaultValue={e?.actual_result ?? ""} className={area} /></Field>
            <Field label="Conclusion"><textarea name="conclusion" defaultValue={e?.conclusion ?? ""} className={area} /></Field>
            <Field label="Next action"><textarea name="next_action" defaultValue={e?.next_action ?? ""} className={area} /></Field>
          </div>
        )}
        {!e?.id && <Field label="Next action"><textarea name="next_action" defaultValue={e?.next_action ?? ""} className={area} /></Field>}
        {!disabled && <Button size="sm">{e?.id ? "Save experiment" : "Create draft"}</Button>}
      </fieldset>
    </form>
  );
}
