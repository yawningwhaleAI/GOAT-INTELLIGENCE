import { Suspense } from "react";
import { getDb } from "@/lib/db";
import { can, CHANNEL_LABEL, STOCK_CHANNELS } from "@/lib/domain";
import { holdoutReadout, measurementLadder, NON_CAUSAL_COMPARISON_NOTE } from "@/lib/analytics/measurement";
import { FilterBar } from "@/components/filter-bar";
import { Badge, Button, Note, PageHeader, fmtDate, fmtNum, fmtPct } from "@/components/ui";
import { filterOptions, loadMeasurementView, loadView, type SP } from "../view";
import { ClockBanner, Field, Flash, LevelCard, Section, inputCls } from "../parts";
import { addCode, addOrderReport, addShipment, runDispatcher, saveProgramme } from "./actions";

export const metadata = { title: "Measurement & holdout" };

export default async function Measurement({ searchParams }: { searchParams: Promise<SP> }) {
  const { sp, session, facts, all, filters } = await loadView(searchParams);
  const m = await loadMeasurementView(filters, facts);
  const { clock, levels } = measurementLadder(facts, m);
  const h = holdoutReadout(m, facts.asOf);
  const db = await getDb();
  const campaigns = await db.query<{ id: string; label: string }>("select id, label from qr_campaigns order by id");
  const queue = await db.query<{ kind: string; status: string; reason: string | null; n: number }>(
    `select kind, status, coalesce(status_reason, '') as reason, count(*)::int as n from reminder_messages
      where data_source <> 'synthetic' group by 1,2,3 order by 1,2`);
  const shipByChannel = STOCK_CHANNELS.map((c) => ({ c, units: m.shipments.filter((s) => s.channel === c).reduce((a, s) => a + s.units, 0) }));
  const canWork = can(session.role, "manageWork"), canProg = can(session.role, "manageProgramme");
  const p = m.programme;
  const pctBar = (x: number) => <span className="block h-1.5 w-full rounded-full bg-line"><span className="block h-1.5 rounded-full bg-ink" style={{ width: `${Math.round((x || 0) * 100)}%` }} /></span>;

  return (
    <>
      <PageHeader title="Measurement & holdout"
        description="The QR experience is customer-intelligence infrastructure. Each level of the ladder answers a different question, and repeat purchase is only read from verified order data at months 6–9." />
      <Flash sp={sp} />
      <Suspense><FilterBar options={filterOptions(all)} keys={["product", "channel", "source"]} /></Suspense>
      <ClockBanner clock={clock} />
      <div className="mb-8 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{levels.map((l) => <LevelCard key={l.level} level={l} />)}</div>

      <Section className="mb-6" title="Reminder holdout (the causal test)"
        subtitle={`Opted-in customers are randomised ${p?.reminder_arm_pct ?? 50}/${100 - (p?.reminder_arm_pct ?? 50)} to reminders vs no reminders. Analysis is intention-to-treat: people who later withdraw stay in their arm.`}
        right={p && <Badge tone={p.status === "active" ? "good" : "neutral"}>{p.status}</Badge>}>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="text-left text-ink-2"><tr>
              {["Arm", "Assigned", "Withdrew later", `Past ${h.windowDays}-day window`, "Reminders scheduled", "Delivered to", "Clicked", "Click-through", "Leakage"].map((x) => <th key={x} className="py-1.5 pr-3 font-medium">{x}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-line tabular-nums">
              {(["reminder", "holdout"] as const).map((a) => {
                const r = h.arms[a];
                return (
                  <tr key={a}>
                    <td className="py-2 pr-3 font-medium">{a === "reminder" ? "Reminder" : "Holdout (no reminders)"}</td>
                    <td className="py-2 pr-3">{fmtNum(r.assigned)}</td><td className="py-2 pr-3">{fmtNum(r.withdrawn)}</td><td className="py-2 pr-3">{fmtNum(r.matured)}</td>
                    <td className="py-2 pr-3">{fmtNum(r.scheduled)}</td><td className="py-2 pr-3">{fmtNum(r.delivered)}</td><td className="py-2 pr-3">{fmtNum(r.clicked)}</td>
                    <td className="py-2 pr-3">{a === "reminder" ? fmtPct(r.ctr, 1) : "—"}</td>
                    <td className="py-2 pr-3">{a === "holdout" ? (r.leakage === 0 ? <Badge tone="good">0 · clean</Badge> : <Badge tone="bad">{r.leakage} — investigate</Badge>) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-line p-4">
            <p className="text-[12px] text-ink-2">Randomisation balance</p>
            <p className="mt-1 text-[18px] font-semibold">{fmtPct(h.balance.reminderShare, 1)} <span className="text-[13px] font-normal text-ink-2">in reminder arm (expected {fmtPct(h.balance.expectedShare)})</span></p>
            <p className="mt-1 text-[12px]">{h.balance.ok ? <Badge tone="good">Balanced · p={h.balance.p.toFixed(2)}</Badge> : <Badge tone="bad">Sample-ratio mismatch · p={h.balance.p.toFixed(3)}</Badge>}</p>
          </div>
          <div className="rounded-xl border border-line p-4">
            <p className="text-[12px] text-ink-2">Sample needed for a {fmtPct(m.settings.baseline_repeat_rate)} → {fmtPct(m.settings.target_repeat_rate)} repeat lift</p>
            <p className="mt-1 text-[18px] font-semibold">{fmtNum(h.power.neededPerArm)} <span className="text-[13px] font-normal text-ink-2">per arm (80% power, α 0.05)</span></p>
            <div className="mt-2">{pctBar(h.power.progress)}</div>
            <p className="mt-1 text-[12px] text-ink-2">{fmtNum(h.power.maturedPerArm)} per arm past the outcome window ({fmtPct(h.power.progress)}). A larger lift ({fmtPct(m.settings.baseline_repeat_rate)} → 40%) would need about {fmtNum(h.power.alternative)} per arm.</p>
          </div>
          <div className="rounded-xl border border-line p-4">
            <p className="text-[12px] text-ink-2">Repeat-purchase outcome</p>
            {h.outcome ? (
              <>
                <p className="mt-1 text-[18px] font-semibold">{fmtPct(h.outcome.reminderRate, 1)} vs {fmtPct(h.outcome.holdoutRate, 1)}</p>
                <p className="text-[12px] text-ink-2">Difference {fmtPct(h.outcome.diff, 1)} (95% {fmtPct(h.outcome.ciLow, 1)} to {fmtPct(h.outcome.ciHigh, 1)}), p={h.outcome.p.toFixed(3)}. n={h.outcome.nReminder}/{h.outcome.nHoldout}.{h.outcome.underpowered ? " Underpowered: treat as preliminary." : ""}</p>
              </>
            ) : <p className="mt-1 text-[13px] text-ink-2">{h.outcomeReason}</p>}
          </div>
        </div>
        <Note className="mt-4">{NON_CAUSAL_COMPARISON_NOTE}</Note>
      </Section>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Section title="Programme settings" subtitle={p ? `Last changed by ${p.updated_by ?? "—"} on ${fmtDate(p.updated_at)}` : "No programme configured"}>
          {canProg ? (
            <form action={saveProgramme} className="grid grid-cols-2 gap-3">
              <Field label="Status"><select name="status" defaultValue={p?.status ?? "draft"} className={inputCls}>{["draft", "active", "paused", "ended"].map((s) => <option key={s}>{s}</option>)}</select></Field>
              <Field label="Launch date (programme clock)"><input type="date" name="launch_date" defaultValue={m.settings.launch_date ?? ""} className={inputCls} /></Field>
              <Field label="Reminder-arm share (%)" hint="Locked once anyone is assigned."><input name="reminder_arm_pct" type="number" min={1} max={99} defaultValue={p?.reminder_arm_pct ?? 50} className={inputCls} /></Field>
              <Field label="Reminder days after scan" hint="1–3 values, e.g. 28 or 25, 35"><input name="offsets" defaultValue={(p?.schedule_offsets_days ?? [28]).join(", ")} className={inputCls} /></Field>
              <Field label="Baseline repeat rate" hint="Replace with GOAT's D2C repeat data"><input name="baseline" type="number" step="0.01" defaultValue={m.settings.baseline_repeat_rate} className={inputCls} /></Field>
              <Field label="Target repeat rate"><input name="target" type="number" step="0.01" defaultValue={m.settings.target_repeat_rate} className={inputCls} /></Field>
              <div className="col-span-2"><Button size="sm">Save settings</Button></div>
            </form>
          ) : (
            <dl className="grid grid-cols-2 gap-2 text-[13px]">
              <dt className="text-ink-2">Status</dt><dd>{p?.status ?? "—"}</dd>
              <dt className="text-ink-2">Reminder days after scan</dt><dd>{p?.schedule_offsets_days.join(", ")}</dd>
              <dt className="text-ink-2">Split</dt><dd>{p?.reminder_arm_pct}/{100 - (p?.reminder_arm_pct ?? 50)}</dd>
              <dt className="text-ink-2">Launch</dt><dd>{m.settings.launch_date ?? "not set"}</dd>
            </dl>
          )}
        </Section>

        <Section title="Message queue (non-synthetic)" subtitle="Nothing is sent without a messaging provider. Customers in the holdout never get a reorder reminder; the database rejects it.">
          {queue.length ? (
            <table className="w-full text-[13px]"><tbody className="divide-y divide-line">
              {queue.map((q, i) => <tr key={i}><td className="py-1.5">{q.kind === "reorder_reminder" ? "Reorder reminder" : "Feedback check-in"}</td><td className="py-1.5">{q.status}</td><td className="py-1.5 text-ink-2">{q.reason}</td><td className="py-1.5 text-right tabular-nums">{q.n}</td></tr>)}
            </tbody></table>
          ) : <p className="text-[13px] text-ink-2">No messages from real or demo entries yet.</p>}
          {canWork && <form action={runDispatcher} className="mt-3"><Button size="sm" variant="secondary">Run dispatcher now</Button></form>}
        </Section>
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Section title="Exposure: QR-tagged units shipped" subtitle="Entered from warehouse dispatch. Denominator for scan rate; not sales.">
          <ul className="mb-4 grid grid-cols-2 gap-2 text-[13px]">
            {shipByChannel.map((s) => <li key={s.c} className="flex justify-between rounded-lg bg-black/[0.03] px-3 py-1.5"><span>{CHANNEL_LABEL[s.c]}</span><span className="tabular-nums">{fmtNum(s.units)}</span></li>)}
          </ul>
          {canWork && (
            <form action={addShipment} className="grid grid-cols-2 gap-3">
              <Field label="QR campaign"><select name="campaign_id" className={inputCls}>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.id}</option>)}</select></Field>
              <Field label="Shipped on"><input type="date" name="shipped_on" required className={inputCls} /></Field>
              <Field label="Units"><input type="number" name="units" min={1} required className={inputCls} /></Field>
              <Field label="Note"><input name="note" maxLength={200} className={inputCls} /></Field>
              <div className="col-span-2"><Button size="sm" variant="secondary">Add shipment</Button></div>
            </form>
          )}
        </Section>

        <Section title="Attribution: per-arm coupon codes" subtitle="One brand-funded code per arm, only where the platform supports and reports it. Platform support is unconfirmed.">
          <table className="mb-3 w-full text-[12px]">
            <thead className="text-left text-ink-2"><tr><th className="py-1 font-medium">Platform</th><th className="font-medium">Coupon codes</th><th className="font-medium">Repeat reports</th><th className="font-medium">Pin-code reports</th></tr></thead>
            <tbody className="divide-y divide-line">{Object.entries(m.capabilities).map(([k, v]) => <tr key={k}><td className="py-1">{CHANNEL_LABEL[k] ?? k}</td><td>{v.coupon_codes}</td><td>{v.repeat_reports}</td><td>{v.pin_code_reports}</td></tr>)}</tbody>
          </table>
          {m.codes.length > 0 && <ul className="mb-3 space-y-1 text-[12px]">{m.codes.map((c) => <li key={c.code} className="flex gap-2"><span className="font-mono">{c.code}</span><span className="text-ink-2">{CHANNEL_LABEL[c.platform]} · {c.arm} · {c.status}</span></li>)}</ul>}
          {canWork && (
            <form action={addCode} className="grid grid-cols-2 gap-3">
              <Field label="Code"><input name="code" required className={inputCls} placeholder="GOATR28" /></Field>
              <Field label="Platform"><select name="platform" className={inputCls}>{STOCK_CHANNELS.map((c) => <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>)}</select></Field>
              <Field label="Arm"><select name="arm" className={inputCls}><option value="reminder">Reminder</option><option value="holdout">Holdout</option></select></Field>
              <Field label="Status"><select name="status" className={inputCls}>{["requested", "active", "retired", "not_supported"].map((s) => <option key={s}>{s}</option>)}</select></Field>
              <div className="col-span-2"><Button size="sm" variant="secondary">Save code</Button></div>
            </form>
          )}
        </Section>
      </div>

      <Section title="Behaviour: verified order reports" subtitle="The only accepted evidence of repeat purchase. Scans, clicks and stated intent are never counted here.">
        {m.orderReports.length ? (
          <table className="mb-4 w-full text-[12px]">
            <thead className="text-left text-ink-2"><tr>{["Source", "Platform", "Arm", "Period", "Group", "Repeat orders", "Repeat customers", "Data"].map((x) => <th key={x} className="py-1 font-medium">{x}</th>)}</tr></thead>
            <tbody className="divide-y divide-line tabular-nums">{m.orderReports.map((r) => <tr key={r.id}><td className="py-1">{r.source}</td><td>{CHANNEL_LABEL[r.platform]}</td><td>{r.arm ?? "—"}</td><td>{r.period_start} – {r.period_end}</td><td>{r.group_size ?? "—"}</td><td>{r.repeat_orders}</td><td>{r.repeat_customers ?? "—"}</td><td>{r.data_source}</td></tr>)}</tbody>
          </table>
        ) : <p className="mb-4 text-[13px] text-ink-2">None recorded. Behaviour-level metrics show as unavailable.</p>}
        {canWork && (
          <form action={addOrderReport} className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Field label="Source"><select name="source" className={inputCls}><option value="platform_coupon_report">Platform coupon report</option><option value="order_integration">Order integration</option><option value="d2c_order_system">D2C order system</option></select></Field>
            <Field label="Platform"><select name="platform" className={inputCls}>{STOCK_CHANNELS.map((c) => <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>)}</select></Field>
            <Field label="Arm"><select name="arm" className={inputCls}><option value="">Not arm-specific</option><option value="reminder">Reminder</option><option value="holdout">Holdout</option></select></Field>
            <Field label="Coupon code (optional)"><input name="code" className={inputCls} /></Field>
            <Field label="Period start"><input type="date" name="period_start" required className={inputCls} /></Field>
            <Field label="Period end"><input type="date" name="period_end" required className={inputCls} /></Field>
            <Field label="Group size"><input type="number" name="group_size" min={1} className={inputCls} /></Field>
            <Field label="Repeat orders"><input type="number" name="repeat_orders" min={0} required className={inputCls} /></Field>
            <Field label="Repeat customers"><input type="number" name="repeat_customers" min={0} className={inputCls} /></Field>
            <Field label="Note"><input name="note" maxLength={200} className={inputCls} /></Field>
            <div className="col-span-2 self-end md:col-span-2"><Button size="sm" variant="secondary">Record report</Button></div>
          </form>
        )}
      </Section>
    </>
  );
}
