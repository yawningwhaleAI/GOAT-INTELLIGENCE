import Link from "next/link";
import { getDb } from "@/lib/db";
import { can, RECO_AREA_LABEL, RECO_AREAS, RECO_STATUS_LABEL, RECO_STATUSES, type RecoStatus } from "@/lib/domain";
import { Badge, Button, PageHeader, fmtDate } from "@/components/ui";
import { loadView, type SP } from "../view";
import { Field, Flash, Section, inputCls } from "../parts";
import { changeStatus, createRecommendation } from "./actions";

export const metadata = { title: "Recommendations" };
const TONE: Record<RecoStatus, "neutral" | "info" | "good" | "warn" | "accent" | "bad"> = { new: "accent", under_review: "info", approved: "good", in_progress: "info", completed: "good", rejected: "neutral" };

export default async function Recommendations({ searchParams }: { searchParams: Promise<SP> }) {
  const { sp, session } = await loadView(searchParams);
  const db = await getDb();
  const recs = await db.query<{ id: string; title: string; description: string; area: keyof typeof RECO_AREA_LABEL; priority: string; status: RecoStatus; source_insight_id: string | null;
    experiment_id: string | null; evidence_summary: string | null; owner: string | null; created_by: string; updated_at: string }>(
    `select * from recommendations order by case status when 'new' then 0 when 'under_review' then 1 when 'approved' then 2 when 'in_progress' then 3 when 'completed' then 4 else 5 end,
       case priority when 'high' then 0 when 'medium' then 1 else 2 end, updated_at desc`);
  const hist = await db.query<{ recommendation_id: string; from_status: string | null; to_status: string; note: string | null; changed_by: string; changed_at: string }>(
    "select * from recommendation_history order by changed_at");
  const canWork = can(session.role, "manageWork");
  return (
    <>
      <PageHeader title="Recommendations" description="Actions that do not need a controlled test (fix confusing instructions, answer a recurring question on the listing). Anything that claims to move a business metric should be an experiment instead." />
      <Flash sp={sp} />
      <div className="mb-6 flex flex-wrap gap-2 text-[12px]">{RECO_STATUSES.map((s) => <span key={s} className="rounded-full bg-black/[0.04] px-3 py-1">{RECO_STATUS_LABEL[s]}: {recs.filter((r) => r.status === s).length}</span>)}</div>
      <div className="space-y-3">
        {recs.map((r) => (
          <article id={r.id} key={r.id} className="scroll-mt-6 rounded-2xl border border-line bg-surface p-5">
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-semibold">{r.title}</h2>
                <p className="mt-0.5 text-[12px] text-ink-2">{RECO_AREA_LABEL[r.area]} · priority {r.priority} · owner {r.owner ?? "unassigned"} · updated {fmtDate(r.updated_at)}</p>
              </div>
              <Badge tone={TONE[r.status]}>{RECO_STATUS_LABEL[r.status]}</Badge>
            </header>
            <p className="mt-3 whitespace-pre-line text-[14px]">{r.description}</p>
            {r.evidence_summary && <p className="mt-2 text-[12px] text-ink-2"><b>Evidence:</b> {r.evidence_summary}</p>}
            <p className="mt-2 flex gap-3 text-[12px]">
              {r.source_insight_id && <Link className="underline" href={`/dashboard/insights?show=all#${r.source_insight_id}`}>Source insight</Link>}
              {r.experiment_id && <Link className="underline" href={`/dashboard/experiments/${r.experiment_id}`}>Linked experiment</Link>}
            </p>
            <details className="mt-3 text-[12px]">
              <summary className="cursor-pointer text-ink-2">History ({hist.filter((h) => h.recommendation_id === r.id).length})</summary>
              <ol className="mt-2 space-y-1">{hist.filter((h) => h.recommendation_id === r.id).map((h, i) => (
                <li key={i}>{fmtDate(h.changed_at)} · {h.changed_by}: {h.from_status ? `${RECO_STATUS_LABEL[h.from_status as RecoStatus]} → ` : ""}{RECO_STATUS_LABEL[h.to_status as RecoStatus]}{h.note && <span className="text-ink-2"> — {h.note}</span>}</li>
              ))}</ol>
            </details>
            {canWork && (
              <form action={changeStatus} className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
                <input type="hidden" name="id" value={r.id} />
                <Field label="Move to"><select name="status" defaultValue={r.status} className={inputCls}>{RECO_STATUSES.map((s) => <option key={s} value={s}>{RECO_STATUS_LABEL[s]}</option>)}</select></Field>
                <Field label="Owner"><input name="owner" defaultValue={r.owner ?? ""} className={inputCls} /></Field>
                <Field label="Note (required to reject)"><input name="note" maxLength={300} className={`${inputCls} w-72`} /></Field>
                <Button size="sm" variant="secondary">Update</Button>
              </form>
            )}
          </article>
        ))}
      </div>
      {canWork && (
        <Section className="mt-6" title="Add a recommendation">
          <form action={createRecommendation} className="grid gap-3 md:grid-cols-4">
            <Field label="Title"><input name="title" required className={inputCls} /></Field>
            <Field label="Area"><select name="area" className={inputCls}>{RECO_AREAS.map((a) => <option key={a} value={a}>{RECO_AREA_LABEL[a]}</option>)}</select></Field>
            <Field label="Priority"><select name="priority" defaultValue="medium" className={inputCls}><option>high</option><option>medium</option><option>low</option></select></Field>
            <Field label="Owner"><input name="owner" className={inputCls} /></Field>
            <div className="md:col-span-2"><Field label="What to do"><textarea name="description" required className={`${inputCls} h-auto min-h-[70px] py-2`} /></Field></div>
            <div className="md:col-span-2"><Field label="Evidence (n, period, source)"><textarea name="evidence_summary" className={`${inputCls} h-auto min-h-[70px] py-2`} /></Field></div>
            <div><Button size="sm">Add</Button></div>
          </form>
        </Section>
      )}
    </>
  );
}
