"use server";
/** Measurement-programme writes. Every action checks the role server-side and is written to the access log. */
import { getDb } from "@/lib/db";
import { assertPermission, audit } from "@/lib/auth/session";
import { entrySource } from "@/lib/customer";
import { dispatchDue, PROGRAMME_ID } from "@/lib/reminders";
import { STOCK_CHANNELS } from "@/lib/domain";
import { back, int, isDate, num, optStr, str } from "@/lib/dashboard/form";

const PAGE = "/dashboard/measurement";
const guard = async (p: Parameters<typeof assertPermission>[0]) => {
  try { return await assertPermission(p); } catch (e) { back(PAGE, (e as Error).message, "err"); }
};

export async function saveProgramme(f: FormData) {
  const s = (await guard("manageProgramme"))!;
  const db = await getDb();
  const status = str(f, "status");
  const pctArm = int(f, "reminder_arm_pct");
  const offsets = str(f, "offsets").split(/[,\s]+/).filter(Boolean).map(Number);
  const launch = optStr(f, "launch_date");
  const baseline = num(f, "baseline"), target = num(f, "target");
  if (!["draft", "active", "paused", "ended"].includes(status)) back(PAGE, "Unknown status.", "err");
  if (pctArm == null || pctArm < 1 || pctArm > 99) back(PAGE, "Reminder-arm share must be 1–99%.", "err");
  if (!offsets.length || offsets.length > 3 || offsets.some((d) => !Number.isInteger(d) || d < 7 || d > 120)) back(PAGE, "Schedule: 1–3 whole days between 7 and 120, e.g. 28.", "err");
  if (launch && !isDate(launch)) back(PAGE, "Launch date must be a date.", "err");
  if (baseline == null || target == null || baseline <= 0 || baseline >= 1 || target <= baseline || target >= 1) back(PAGE, "Baseline and target are rates between 0 and 1, with target above baseline.", "err");
  const [cur] = await db.query<{ reminder_arm_pct: number }>("select reminder_arm_pct from reminder_programmes where id = $1", [PROGRAMME_ID]);
  const [{ n }] = await db.query<{ n: number }>("select count(*)::int as n from reminder_assignments where programme_id = $1", [PROGRAMME_ID]);
  // Changing the split after people are assigned would mix two randomisation schemes in one readout.
  if (cur && n > 0 && cur.reminder_arm_pct !== pctArm) back(PAGE, `The arm split is locked: ${n} customers are already assigned. End this programme and start a new one to change it.`, "err");
  await db.query(
    `update reminder_programmes set status = $2, reminder_arm_pct = $3, schedule_offsets_days = $4,
       started_on = case when $2 = 'active' then coalesce(started_on, current_date) else started_on end,
       ended_on = case when $2 = 'ended' then coalesce(ended_on, current_date) else null end,
       updated_by = $5, updated_at = now() where id = $1`,
    [PROGRAMME_ID, status, pctArm, offsets, s.email]);
  const [meta] = await db.query<{ value: Record<string, unknown> | string }>("select value from app_meta where key = 'measurement_programme'");
  const v = typeof meta?.value === "string" ? JSON.parse(meta.value) : meta?.value ?? {};
  await db.query(
    `insert into app_meta (key, value) values ('measurement_programme', $1) on conflict (key) do update set value = excluded.value`,
    [JSON.stringify({ ...v, launch_date: launch, baseline_repeat_rate: baseline, target_repeat_rate: target })]);
  await audit(s, "update_programme", PROGRAMME_ID, { status, reminder_arm_pct: pctArm, offsets, launch, baseline, target });
  back(PAGE, "Programme settings saved. New schedules apply to customers assigned from now on.");
}

export async function addShipment(f: FormData) {
  const s = (await guard("manageWork"))!;
  const campaign = str(f, "campaign_id"), date = str(f, "shipped_on"), units = int(f, "units");
  if (!isDate(date) || !units || units <= 0 || units > 10_000_000) back(PAGE, "Enter a date and a positive number of units.", "err");
  const db = await getDb();
  const [c] = await db.query("select 1 from qr_campaigns where id = $1", [campaign]);
  if (!c) back(PAGE, "Unknown QR campaign.", "err");
  await db.query(`insert into qr_shipments (campaign_id, shipped_on, units, source, note, entered_by, data_source) values ($1,$2,$3,'warehouse_manual',$4,$5,$6)`,
    [campaign, date, units, optStr(f, "note"), s.email, entrySource()]);
  await audit(s, "add_shipment", campaign, { units, date });
  back(PAGE, `Recorded ${units.toLocaleString("en-IN")} QR-tagged units for ${campaign}.`);
}

export async function addCode(f: FormData) {
  const s = (await guard("manageWork"))!;
  const code = str(f, "code").toUpperCase(), platform = str(f, "platform"), arm = str(f, "arm"), status = str(f, "status");
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) back(PAGE, "Code: 3–30 letters, digits, - or _.", "err");
  if (!(STOCK_CHANNELS as readonly string[]).includes(platform)) back(PAGE, "Unknown platform.", "err");
  if (!["reminder", "holdout"].includes(arm)) back(PAGE, "Choose the arm the code belongs to.", "err");
  if (!["requested", "active", "retired", "not_supported"].includes(status)) back(PAGE, "Unknown status.", "err");
  const db = await getDb();
  await db.query(
    `insert into attribution_codes (code, platform, programme_id, arm, status, note, created_by) values ($1,$2,$3,$4,$5,$6,$7)
     on conflict (code) do update set status = excluded.status, note = excluded.note`,
    [code, platform, PROGRAMME_ID, arm, status, optStr(f, "note"), s.email]);
  await audit(s, "upsert_attribution_code", code, { platform, arm, status });
  back(PAGE, `Code ${code} saved (${status}).`);
}

export async function addOrderReport(f: FormData) {
  const s = (await guard("manageWork"))!;
  const source = str(f, "source"), platform = str(f, "platform"), arm = optStr(f, "arm");
  const start = str(f, "period_start"), end = str(f, "period_end");
  const groupSize = int(f, "group_size"), orders = int(f, "repeat_orders"), customers = int(f, "repeat_customers");
  if (!["platform_coupon_report", "order_integration", "d2c_order_system"].includes(source)) back(PAGE, "Only verified sources are accepted: platform coupon report, order integration or D2C order system.", "err");
  if (!(STOCK_CHANNELS as readonly string[]).includes(platform)) back(PAGE, "Unknown platform.", "err");
  if (arm && !["reminder", "holdout"].includes(arm)) back(PAGE, "Unknown arm.", "err");
  if (!isDate(start) || !isDate(end) || end < start) back(PAGE, "Enter a valid reporting period.", "err");
  if (orders == null || orders < 0) back(PAGE, "Repeat orders must be 0 or more.", "err");
  if (customers != null && (customers < 0 || (groupSize != null && customers > groupSize))) back(PAGE, "Repeat customers must be between 0 and the group size.", "err");
  if (groupSize != null && groupSize <= 0) back(PAGE, "Group size must be positive.", "err");
  const db = await getDb();
  const code = optStr(f, "code");
  if (code) { const [c] = await db.query("select 1 from attribution_codes where code = $1", [code.toUpperCase()]); if (!c) back(PAGE, "That coupon code is not registered.", "err"); }
  await db.query(
    `insert into verified_order_reports (source, platform, programme_id, arm, code, period_start, period_end, group_size, repeat_orders, repeat_customers, note, entered_by, data_source)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [source, platform, PROGRAMME_ID, arm, code?.toUpperCase() ?? null, start, end, groupSize, orders, customers, optStr(f, "note"), s.email, entrySource()]);
  await audit(s, "add_verified_order_report", platform, { source, arm, start, end });
  back(PAGE, "Verified order report recorded. It is used only inside the repeat-read window.");
}

export async function runDispatcher() {
  const s = (await guard("manageWork"))!;
  const r = await dispatchDue(await getDb());
  await audit(s, "run_dispatcher", "reminder_messages", r);
  back(PAGE, r.provider ? `Dispatcher ran: ${r.due} due, ${r.sent} sent via ${r.provider}.` : `Dispatcher ran: ${r.due} due message(s) not sent — no messaging provider is configured.`);
}
