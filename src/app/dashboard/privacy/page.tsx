import { getDb } from "@/lib/db";
import { can } from "@/lib/domain";
import { CONSENT_LABEL, type ConsentType } from "@/content/privacy";
import { describeRule } from "@/lib/retention";
import { Badge, Button, Note, PageHeader, fmtDate, ymd } from "@/components/ui";
import { loadView, type SP } from "../view";
import { Field, Flash, NoAccess, Section, inputCls } from "../parts";
import { executeRequest, logRequest, rejectRequest, runRetention, savePolicy } from "./actions";

export const metadata = { title: "Privacy operations" };

export default async function PrivacyOps({ searchParams }: { searchParams: Promise<SP> }) {
  const { sp, session } = await loadView(searchParams);
  if (!can(session.role, "managePrivacy")) return <NoAccess what="Privacy operations are limited to admins." />;
  const db = await getDb();
  const consents = await db.query<{ consent_type: ConsentType; granted: number; active: number; withdrawn: number; declined: number; self_service: number; reminder_link: number; staff: number }>(
    `select consent_type,
       count(*) filter (where consent_status = 'granted')::int as granted,
       count(*) filter (where consent_status = 'granted' and withdrawal_timestamp is null)::int as active,
       count(*) filter (where withdrawal_timestamp is not null)::int as withdrawn,
       count(*) filter (where consent_status = 'declined')::int as declined,
       count(*) filter (where withdrawal_method = 'self_service')::int as self_service,
       count(*) filter (where withdrawal_method = 'reminder_link')::int as reminder_link,
       count(*) filter (where withdrawal_method = 'staff_on_request')::int as staff
     from consent_records group by consent_type order by consent_type`);
  const [contacts] = await db.query<{ n: number }>("select count(*)::int as n from customer_contacts");
  const dsrs = await db.query<{ id: string; customer_ref: string; request_type: string; status: string; channel: string; requested_at: string; due_by: string | null; completed_at: string | null; handled_by: string | null; note: string | null; erasure_summary: Record<string, number> | string | null }>(
    "select * from data_subject_requests order by requested_at desc limit 50");
  const policies = await db.query<{ data_category: string; retention_days: number; measured_from: string; action: string; active: boolean; note: string | null; updated_by: string | null; updated_at: string }>(
    "select * from retention_policies order by data_category");
  const action = typeof sp.log === "string" ? sp.log : null;
  const logs = await db.query<{ id: number; actor: string; actor_role: string; action: string; resource: string; detail: unknown; occurred_at: string }>(
    `select * from access_logs ${action ? "where action = $1" : ""} order by occurred_at desc limit 80`, action ? [action] : []);
  const actions = await db.query<{ action: string; n: number }>("select action, count(*)::int as n from access_logs group by action order by n desc");
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <PageHeader title="Privacy operations" description="Consent records, data-subject requests, retention and the access log. These controls support GOAT's obligations; they are not, by themselves, legal compliance. GOAT's counsel should review the notice, consent texts and retention periods (DPDP Act 2023; DPDP Rules 2025 phase in to about May 2027)." />
      <Flash sp={sp} />

      <Section className="mb-6" title="Consents" subtitle={`${contacts?.n ?? 0} contact records held (only for customers with an active message consent, until retention removes them).`}>
        <table className="w-full text-[13px] tabular-nums">
          <thead className="text-left text-[12px] text-ink-2"><tr>{["Consent", "Granted", "Active now", "Withdrawn", "Declined", "via /my", "via message link", "via staff"].map((h) => <th key={h} className="py-1.5 pr-3 font-medium">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">{consents.map((c) => (
            <tr key={c.consent_type}><td className="py-1.5 pr-3">{CONSENT_LABEL[c.consent_type] ?? c.consent_type}</td><td>{c.granted}</td><td>{c.active}</td><td>{c.withdrawn}</td><td>{c.declined}</td><td>{c.self_service}</td><td>{c.reminder_link}</td><td>{c.staff}</td></tr>
          ))}</tbody>
        </table>
      </Section>

      <Section className="mb-6" title="Data-subject requests" subtitle="Self-service deletions from /my complete immediately. Requests by email or to the grievance officer are logged here, verified, then executed.">
        <form action={logRequest} className="mb-4 grid gap-3 md:grid-cols-4">
          <Field label="Request"><select name="request_type" className={inputCls}><option value="deletion">Deletion</option><option value="access">Access / copy</option></select></Field>
          <Field label="Received via"><select name="channel" className={inputCls}><option value="email">Email</option><option value="grievance_officer">Grievance officer</option><option value="other">Other</option></select></Field>
          <Field label="Reference from /my, or requester's email / phone" hint="Used only to find the record; not stored in the request."><input name="contact" required className={inputCls} /></Field>
          <div className="self-end"><Button size="sm" variant="secondary">Log request</Button></div>
        </form>
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead className="text-left text-ink-2"><tr>{["Received", "Type", "Channel", "Reference", "Status", "Due", "Outcome", ""].map((h) => <th key={h} className="py-1.5 pr-3 font-medium">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{dsrs.map((d) => {
              const open = !["completed", "rejected"].includes(d.status);
              const summary = typeof d.erasure_summary === "string" ? JSON.parse(d.erasure_summary) : d.erasure_summary;
              const due = ymd(d.due_by) || null;
              return (
                <tr key={d.id} className="align-top">
                  <td className="py-2 pr-3">{fmtDate(d.requested_at)}</td><td className="pr-3">{d.request_type}</td><td className="pr-3">{d.channel}</td>
                  <td className="pr-3 font-mono">{d.customer_ref === "unmatched" ? "unmatched" : d.customer_ref.slice(0, 8).toUpperCase()}</td>
                  <td className="pr-3"><Badge tone={d.status === "completed" ? "good" : d.status === "rejected" ? "neutral" : "warn"}>{d.status}</Badge></td>
                  <td className="pr-3">{due ? <span className={open && due < today ? "font-medium text-bad" : ""}>{fmtDate(due)}</span> : "—"}</td>
                  <td className="pr-3 text-ink-2">{summary ? Object.entries(summary as Record<string, number>).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(", ") || "nothing held" : d.note}</td>
                  <td className="py-1.5">{open && (
                    <div className="flex flex-wrap gap-1.5">
                      <form action={executeRequest}><input type="hidden" name="id" value={d.id} /><Button size="sm" variant={d.request_type === "deletion" ? "danger" : "secondary"}>{d.request_type === "deletion" ? "Execute erasure" : "Mark fulfilled"}</Button></form>
                      <form action={rejectRequest} className="flex gap-1"><input type="hidden" name="id" value={d.id} /><input name="note" placeholder="Reason" className={`${inputCls} h-8 w-32`} /><Button size="sm" variant="ghost">Reject</Button></form>
                    </div>
                  )}</td>
                </tr>
              );
            })}</tbody>
          </table>
          {!dsrs.length && <p className="text-[13px] text-ink-2">No requests yet.</p>}
        </div>
      </Section>

      <Section className="mb-6" title="Retention" subtitle="Proposed periods (to be confirmed by GOAT). The rule for each category is fixed in code; the period and on/off switch are configurable. Run a dry run first."
        right={<div className="flex gap-2"><form action={runRetention}><input type="hidden" name="mode" value="dry" /><Button size="sm" variant="secondary">Dry run</Button></form><form action={runRetention}><input type="hidden" name="mode" value="run" /><Button size="sm" variant="danger">Apply now</Button></form></div>}>
        <div className="space-y-2">{policies.map((p) => (
          <form key={p.data_category} action={savePolicy} className="grid items-end gap-3 rounded-xl border border-line p-3 md:grid-cols-[1.6fr_110px_90px_1fr_auto]">
            <input type="hidden" name="data_category" value={p.data_category} />
            <div><p className="text-[13px] font-medium capitalize">{p.data_category.replace(/_/g, " ")}</p><p className="text-[12px] text-ink-2">{describeRule(p.data_category)} · {p.action}</p></div>
            <Field label="Days"><input type="number" name="retention_days" min={1} max={3650} defaultValue={p.retention_days} className={inputCls} /></Field>
            <label className="flex items-center gap-2 pb-2 text-[12px]"><input type="checkbox" name="active" defaultChecked={p.active} /> Active</label>
            <Field label="Note"><input name="note" defaultValue={p.note ?? ""} className={inputCls} /></Field>
            <Button size="sm" variant="secondary">Save</Button>
          </form>
        ))}</div>
      </Section>

      <Section title="Access log" subtitle="Logins, verbatim views, copilot questions, exports, erasures and settings changes. Contact details and comment text are never logged.">
        <div className="mb-3 flex flex-wrap gap-1.5 text-[12px]">
          <a href="/dashboard/privacy" className={`rounded-full px-2.5 py-1 ${!action ? "bg-ink text-white" : "bg-black/[0.04]"}`}>All</a>
          {actions.map((a) => <a key={a.action} href={`/dashboard/privacy?log=${a.action}`} className={`rounded-full px-2.5 py-1 ${action === a.action ? "bg-ink text-white" : "bg-black/[0.04]"}`}>{a.action} ({a.n})</a>)}
        </div>
        <table className="w-full text-[12px]">
          <thead className="text-left text-ink-2"><tr>{["When", "Who", "Role", "Action", "Resource", "Detail"].map((h) => <th key={h} className="py-1 pr-3 font-medium">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">{logs.map((l) => (
            <tr key={l.id} className="align-top"><td className="py-1.5 pr-3 whitespace-nowrap">{new Date(l.occurred_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</td><td className="pr-3">{l.actor}</td><td className="pr-3">{l.actor_role}</td><td className="pr-3">{l.action}</td><td className="pr-3">{l.resource}</td>
              <td className="max-w-[360px] truncate font-mono text-[11px] text-ink-2" title={JSON.stringify(l.detail)}>{JSON.stringify(l.detail)}</td></tr>
          ))}</tbody>
        </table>
        <Note className="mt-3">In demo mode the database is embedded (PGlite). With Postgres/Supabase these tables have row-level security enabled and no anonymous or authenticated grants; only the server role reads them.</Note>
      </Section>
    </>
  );
}
