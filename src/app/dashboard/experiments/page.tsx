import Link from "next/link";
import { getDb } from "@/lib/db";
import { can, EXECUTION_LABEL, LEVEL_META, type MeasurementLevel } from "@/lib/domain";
import { Badge, ButtonLink, PageHeader, fmtDate, ymd } from "@/components/ui";
import { loadView, type SP } from "../view";
import { Flash } from "../parts";

export const metadata = { title: "Experiments" };
const TONE = { draft: "neutral", running: "info", completed: "good", stopped: "warn" } as const;

export default async function Experiments({ searchParams }: { searchParams: Promise<SP> }) {
  const { sp, session } = await loadView(searchParams);
  const rows = await (await getDb()).query<{ id: string; experiment_name: string; status: keyof typeof TONE; measurement_level: MeasurementLevel | null; execution: keyof typeof EXECUTION_LABEL;
    primary_kpi: string; readable_from: string | null; start_date: string | null; source_insight_id: string | null; target_segment: string }>(
    `select id, experiment_name, status, measurement_level, execution, primary_kpi, readable_from, start_date, source_insight_id, target_segment from experiments
      order by case status when 'running' then 0 when 'draft' then 1 when 'completed' then 2 else 3 end, updated_at desc`);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHeader title="Experiments" description="Every insight worth acting on becomes a tracked experiment with a hypothesis, segment, control and treatment, a primary KPI at a stated measurement level, baseline, target, result and conclusion."
        right={can(session.role, "manageWork") && <ButtonLink href="/dashboard/experiments/new" size="sm">New experiment</ButtonLink>} />
      <Flash sp={sp} />
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full text-[13px]">
          <thead className="text-left text-[12px] text-ink-2"><tr>{["Experiment", "Status", "KPI level", "Runs in", "Primary KPI", "Readable from", "Source"].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="px-4 py-3"><Link className="font-medium hover:underline" href={`/dashboard/experiments/${r.id}`}>{r.experiment_name}</Link><p className="mt-0.5 line-clamp-1 text-[12px] text-ink-2">{r.target_segment}</p></td>
                <td className="px-4 py-3"><Badge tone={TONE[r.status]}>{r.status}</Badge>{r.start_date && <p className="mt-1 text-[11px] text-ink-3">since {fmtDate(r.start_date)}</p>}</td>
                <td className="px-4 py-3">{r.measurement_level ? LEVEL_META[r.measurement_level].label : "—"}</td>
                <td className="px-4 py-3 text-[12px]">{EXECUTION_LABEL[r.execution]}</td>
                <td className="px-4 py-3 text-[12px]">{r.primary_kpi}</td>
                <td className="px-4 py-3 text-[12px]">{r.readable_from ? <>{fmtDate(r.readable_from)}{ymd(r.readable_from) > today && <Badge className="ml-1">not yet</Badge>}</> : "—"}</td>
                <td className="px-4 py-3 text-[12px]">{r.source_insight_id ? <Link className="underline" href={`/dashboard/insights?show=all#${r.source_insight_id}`}>insight</Link> : "manual"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
