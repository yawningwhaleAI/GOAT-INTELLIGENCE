/**
 * Measurement philosophy (red-team review §B6): the QR experience is customer-intelligence infrastructure,
 * not a 90-day repeat-purchase experiment. Every metric belongs to one level of a ladder:
 *   0 Exposure -> 1 Engagement -> 2 Intent -> 3 Behaviour -> 4 Incrementality   (+ Feedback alongside)
 * Rules enforced here, not just written in docs:
 *   - Scans, reminder clicks and stated intent are never reported as repeat purchases.
 *   - Behaviour comes ONLY from verified order reports (per-group coupon codes / order integration).
 *   - Days 0-89: report engagement and feedback only. Intent from Day 90. Repeat outcomes from month 6.
 *   - The only causal comparison is reminder vs randomised holdout among opt-ins; scanners vs non-scanners is refused.
 */
import type { Db } from "@/lib/db";
import type { Facts } from "./data";
import type { Filters } from "./filters";
import { MIN_N, pct, round, sampleRatioCheck, sampleSizePerGroup, twoProportion } from "./stats";

const DAY = 86_400_000;

export type ProgrammeSettings = {
  launch_date: string | null;
  engagement_only_days: number;
  repeat_read_from_months: number;
  repeat_read_to_months: number;
  baseline_repeat_rate: number;
  target_repeat_rate: number;
  alpha: number;
  power: number;
  outcome_window_days?: number;
  note?: string;
};
export const DEFAULT_SETTINGS: ProgrammeSettings = {
  launch_date: null, engagement_only_days: 90, repeat_read_from_months: 6, repeat_read_to_months: 9,
  baseline_repeat_rate: 0.22, target_repeat_rate: 0.3, alpha: 0.05, power: 0.8, outcome_window_days: 90,
};

export type ReminderProgramme = {
  id: string; name: string; status: string; reminder_arm_pct: number; schedule_offsets_days: number[];
  started_on: string | null; experiment_id: string | null; updated_by: string | null; updated_at: Date;
};
export type ReminderFact = {
  assignment_id: string; customer_id: string; arm: "reminder" | "holdout"; assigned_at: Date; withdrawn_at: Date | null;
  product_id: string | null; channel: string | null; data_source: string;
  scheduled: number; sent: number; delivered: number; cancelled: number; first_click_at: Date | null; clicks: number;
};
export type ShipmentFact = { campaign_id: string; product_id: string; channel: string; shipped_on: string; units: number; data_source: string };
export type OrderReport = {
  id: string; source: string; platform: string; arm: string | null; code: string | null; period_start: string; period_end: string;
  group_size: number | null; repeat_orders: number; repeat_customers: number | null; data_source: string; entered_by: string; note: string | null;
};
export type Capability = Record<string, { coupon_codes: string; repeat_reports: string; pin_code_reports: string }>;

export type MeasurementData = {
  settings: ProgrammeSettings;
  programme: ReminderProgramme | null;
  reminders: ReminderFact[];
  shipments: ShipmentFact[];
  orderReports: OrderReport[];
  codes: { code: string; platform: string; arm: string | null; status: string }[];
  capabilities: Capability;
};

const dt = (v: unknown) => (v == null ? null : v instanceof Date ? v : new Date(String(v)));
const ymd = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

export async function loadMeasurement(db: Db): Promise<MeasurementData> {
  const [meta, prog, rem, ship, reports, codes] = await Promise.all([
    db.query<{ key: string; value: unknown }>("select key, value from app_meta where key in ('measurement_programme','attribution_capabilities')"),
    db.query<Record<string, unknown>>("select * from reminder_programmes order by id limit 1"),
    db.query<Record<string, unknown>>("select * from v_reminder_facts"),
    db.query<Record<string, unknown>>(
      `select s.campaign_id, q.product_id, q.channel, s.shipped_on, s.units, s.data_source
         from qr_shipments s join qr_campaigns q on q.id = s.campaign_id`),
    db.query<Record<string, unknown>>("select * from verified_order_reports order by period_start"),
    db.query<{ code: string; platform: string; arm: string | null; status: string }>("select code, platform, arm, status from attribution_codes order by created_at"),
  ]);
  const m = Object.fromEntries(meta.map((r) => [r.key, typeof r.value === "string" ? JSON.parse(r.value) : r.value]));
  const p = prog[0];
  return {
    settings: { ...DEFAULT_SETTINGS, ...(m.measurement_programme ?? {}) },
    capabilities: (m.attribution_capabilities ?? {}) as Capability,
    programme: p ? {
      id: String(p.id), name: String(p.name), status: String(p.status), reminder_arm_pct: Number(p.reminder_arm_pct),
      schedule_offsets_days: (p.schedule_offsets_days as number[]) ?? [], started_on: ymd(p.started_on),
      experiment_id: (p.experiment_id as string) ?? null, updated_by: (p.updated_by as string) ?? null, updated_at: dt(p.updated_at)!,
    } : null,
    reminders: rem.map((r) => ({
      assignment_id: String(r.assignment_id), customer_id: String(r.customer_id), arm: r.arm as "reminder" | "holdout",
      assigned_at: dt(r.assigned_at)!, withdrawn_at: dt(r.withdrawn_at), product_id: (r.product_id as string) ?? null,
      channel: (r.campaign_channel as string) ?? null, data_source: String(r.data_source),
      scheduled: Number(r.reminders_scheduled), sent: Number(r.reminders_sent), delivered: Number(r.reminders_delivered),
      cancelled: Number(r.reminders_cancelled), first_click_at: dt(r.first_click_at), clicks: Number(r.clicks),
    })),
    shipments: ship.map((s) => ({ campaign_id: String(s.campaign_id), product_id: String(s.product_id), channel: String(s.channel),
      shipped_on: ymd(s.shipped_on)!, units: Number(s.units), data_source: String(s.data_source) })),
    orderReports: reports.map((r) => ({
      id: String(r.id), source: String(r.source), platform: String(r.platform), arm: (r.arm as string) ?? null, code: (r.code as string) ?? null,
      period_start: ymd(r.period_start)!, period_end: ymd(r.period_end)!, group_size: r.group_size == null ? null : Number(r.group_size),
      repeat_orders: Number(r.repeat_orders), repeat_customers: r.repeat_customers == null ? null : Number(r.repeat_customers),
      data_source: String(r.data_source), entered_by: String(r.entered_by), note: (r.note as string) ?? null,
    })),
    codes,
  };
}

/** Filters that make sense for measurement data (no PII; customer-level filters apply via facts). */
export function filterMeasurement(m: MeasurementData, f: Filters, facts: Facts): MeasurementData {
  const inView = new Set(facts.customers.map((c) => c.customer_id));
  const from = f.from ?? "0000-00-00", to = f.to ?? "9999-99-99";
  return {
    ...m,
    reminders: m.reminders.filter((r) => inView.has(r.customer_id) && (!f.product || r.product_id === f.product) && (!f.channel || r.channel === f.channel)),
    shipments: m.shipments.filter((s) => (!f.product || s.product_id === f.product) && (!f.channel || s.channel === f.channel)
      && (!f.source || s.data_source === f.source) && s.shipped_on >= from && s.shipped_on <= to),
  };
}

/* ---------------- Programme clock ---------------- */
export type Phase = "not_configured" | "pre_launch" | "engagement_only" | "intent_reporting" | "repeat_read" | "post_read";
export const PHASE_LABEL: Record<Phase, string> = {
  not_configured: "Launch date not set",
  pre_launch: "Before launch",
  engagement_only: "Days 0–89: engagement and feedback only",
  intent_reporting: "Day 90 to month 6: engagement, feedback and intent; repeat outcomes accumulating",
  repeat_read: "Months 6–9: repeat-purchase read window",
  post_read: "After month 9: repeat read complete",
};
const addMonths = (iso: string, months: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
};
const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

export function programmeClock(s: ProgrammeSettings, asOf: Date) {
  if (!s.launch_date) return { phase: "not_configured" as Phase, day: null, launchDate: null, intentFrom: null, repeatReadFrom: null, repeatReadTo: null };
  const day = Math.floor((asOf.getTime() - Date.parse(`${s.launch_date}T00:00:00Z`)) / DAY);
  const intentFrom = addDays(s.launch_date, s.engagement_only_days);
  const repeatReadFrom = addMonths(s.launch_date, s.repeat_read_from_months);
  const repeatReadTo = addMonths(s.launch_date, s.repeat_read_to_months);
  const today = asOf.toISOString().slice(0, 10);
  const phase: Phase = day < 0 ? "pre_launch"
    : day < s.engagement_only_days ? "engagement_only"
    : today < repeatReadFrom ? "intent_reporting"
    : today <= repeatReadTo ? "repeat_read" : "post_read";
  return { phase, day, launchDate: s.launch_date, intentFrom, repeatReadFrom, repeatReadTo };
}
export const intentUnlocked = (p: Phase) => p === "intent_reporting" || p === "repeat_read" || p === "post_read";
export const repeatUnlocked = (p: Phase) => p === "repeat_read" || p === "post_read";

/* ---------------- The ladder ---------------- */
export type MetricKind = "measured" | "proxy" | "stated" | "needs_integration";
export type LadderMetric = { label: string; value: number | null; display: string; num?: number; den?: number; kind: MetricKind; note?: string };
export type LevelStatus = "reported" | "locked" | "unavailable" | "accumulating";
export type Level = { level: "exposure" | "engagement" | "intent" | "behaviour" | "incrementality" | "feedback"; status: LevelStatus; statusNote: string; metrics: LadderMetric[] };

const pctStr = (x: number) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : "—");
const intStr = (x: number) => x.toLocaleString("en-IN");

export function measurementLadder(facts: Facts, m: MeasurementData): { clock: ReturnType<typeof programmeClock>; levels: Level[] } {
  const clock = programmeClock(m.settings, facts.asOf);
  const units = m.shipments.reduce((a, s) => a + s.units, 0);
  const firstPerProduct = new Set(facts.scans.map((s) => `${s.customer_id}:${s.product_id}`)).size;
  const customers = facts.customers.length;
  const profiled = facts.customers.filter((c) => c.has_profile).length;
  const fu = facts.customers.filter((c) => c.follow_up_opt_in).length;
  const mk = facts.customers.filter((c) => c.marketing_opt_in_ever).length;

  const exposure: Level = {
    level: "exposure",
    status: units ? "reported" : "unavailable",
    statusNote: units ? "From warehouse dispatch records entered by GOAT." : "No QR-tagged shipments recorded yet. Enter them on the Measurement page.",
    metrics: [
      { label: "QR-tagged units shipped", value: units || null, display: units ? intStr(units) : "—", kind: units ? "measured" : "needs_integration" },
      { label: "Unique customer-product scans per unit shipped", value: units ? pct(firstPerProduct, units) : null, display: units ? pctStr(pct(firstPerProduct, units)) : "—",
        num: firstPerProduct, den: units, kind: "measured", note: "Scan rate, not a sell-through rate: units may still be in stores." },
    ],
  };
  const engagement: Level = {
    level: "engagement", status: "reported", statusNote: "Not repeat purchase. People who scan are a self-selected, more engaged group.",
    metrics: [
      { label: "Unique scanning customers", value: customers, display: intStr(customers), kind: "measured" },
      { label: "Completed concern profile", value: pct(profiled, customers), display: pctStr(pct(profiled, customers)), num: profiled, den: customers, kind: "measured" },
      { label: "Opted into the feedback check-in", value: pct(fu, customers), display: pctStr(pct(fu, customers)), num: fu, den: customers, kind: "measured" },
      { label: "Opted into marketing reminders (ever)", value: pct(mk, customers), display: pctStr(pct(mk, customers)), num: mk, den: customers, kind: "measured",
        note: "Offered from the launch date only." },
    ],
  };

  const remArm = m.reminders.filter((r) => r.arm === "reminder");
  const delivered = remArm.filter((r) => r.delivered > 0);
  const clicked = delivered.filter((r) => r.first_click_at);
  const routineViewers = new Set(facts.events.filter((e) => e.event_type === "routine_viewed").map((e) => e.customer_id));
  const deeper = new Set(facts.events.filter((e) => ["routine_step_expanded", "education_viewed", "conditioner_info_viewed", "product_link_clicked"].includes(e.event_type)).map((e) => e.customer_id));
  const deepN = [...routineViewers].filter((c) => deeper.has(c)).length;
  const intentAns = facts.feedback.filter((x) => x.repurchase_intent);
  const intentPos = intentAns.filter((x) => x.repurchase_intent === "definitely" || x.repurchase_intent === "probably").length;
  const intentOpen = intentUnlocked(clock.phase);
  const intent: Level = {
    level: "intent",
    status: intentOpen ? "reported" : "locked",
    statusNote: intentOpen ? "Clicks and stated intent are signals of interest. They are not orders."
      : clock.intentFrom ? `Reported from Day ${m.settings.engagement_only_days} (${clock.intentFrom}). Until then, engagement and feedback only.` : "Set the launch date to start the programme clock.",
    metrics: intentOpen ? [
      { label: "Reminder click-through (unique clickers / delivered)", value: pct(clicked.length, delivered.length), display: pctStr(pct(clicked.length, delivered.length)), num: clicked.length, den: delivered.length, kind: "measured" },
      { label: "Routine viewers who engaged further", value: pct(deepN, routineViewers.size), display: pctStr(pct(deepN, routineViewers.size)), num: deepN, den: routineViewers.size, kind: "measured" },
    ] : [],
  };

  const verified = m.orderReports;
  const repeatOpen = repeatUnlocked(clock.phase);
  const behaviour: Level = {
    level: "behaviour",
    status: !verified.length ? "unavailable" : repeatOpen ? "reported" : "accumulating",
    statusNote: !verified.length
      ? "Unavailable: no platform coupon report or order integration has been recorded. Repeat purchase is not inferred from scans, clicks or stated intent."
      : repeatOpen ? "From verified order reports only." : `Verified reports are being collected; repeat outcomes are read from month ${m.settings.repeat_read_from_months} (${clock.repeatReadFrom}).`,
    metrics: verified.length && repeatOpen ? [
      { label: "Verified repeat orders (all reports)", value: verified.reduce((a, r) => a + r.repeat_orders, 0), display: intStr(verified.reduce((a, r) => a + r.repeat_orders, 0)), kind: "measured" },
    ] : [
      { label: "Proxy only: stated repurchase intent", value: null, display: "see Feedback", kind: "proxy", note: "Survey answer; never reported as repeat purchase." },
    ],
  };

  const h = holdoutReadout(m, facts.asOf);
  const incrementality: Level = {
    level: "incrementality",
    status: !m.reminders.length ? "unavailable" : h.outcome ? "reported" : "accumulating",
    statusNote: !m.reminders.length ? "No customers assigned yet. Assignment starts when someone opts into marketing reminders."
      : h.outcome ? "Reminder arm vs randomised holdout, from verified per-arm order reports." : h.outcomeReason,
    metrics: [
      { label: "Assigned to reminder arm", value: h.arms.reminder.assigned, display: intStr(h.arms.reminder.assigned), kind: "measured" },
      { label: "Assigned to holdout (no reminders)", value: h.arms.holdout.assigned, display: intStr(h.arms.holdout.assigned), kind: "measured" },
      { label: `Needed per arm (${pctStr(m.settings.baseline_repeat_rate)} → ${pctStr(m.settings.target_repeat_rate)}, 80% power)`, value: h.power.neededPerArm, display: intStr(h.power.neededPerArm), kind: "measured" },
    ],
  };

  const scored = facts.feedback.filter((x) => x.satisfaction_score != null);
  const feedback: Level = {
    level: "feedback", status: "reported",
    statusNote: "Self-reported by customers who chose to answer. Describes experience; it is not evidence of product efficacy.",
    metrics: [
      { label: "Feedback responses", value: facts.feedback.length, display: intStr(facts.feedback.length), kind: "measured" },
      { label: "Average satisfaction (1–5)", value: scored.length ? round(scored.reduce((a, x) => a + x.satisfaction_score!, 0) / scored.length) : null,
        display: scored.length ? (scored.reduce((a, x) => a + x.satisfaction_score!, 0) / scored.length).toFixed(2) : "—", num: scored.length, kind: "stated" },
      { label: "Stated repurchase intent (definitely/probably)", value: pct(intentPos, intentAns.length), display: pctStr(pct(intentPos, intentAns.length)), num: intentPos, den: intentAns.length, kind: "stated",
        note: "What respondents say, not what they do. Not a repeat purchase." },
    ],
  };
  return { clock, levels: [exposure, engagement, intent, behaviour, incrementality, feedback] };
}

/* ---------------- Reminder holdout ---------------- */
export function holdoutReadout(m: MeasurementData, asOf: Date) {
  const clock = programmeClock(m.settings, asOf);
  const windowDays = m.settings.outcome_window_days ?? 90;
  const arm = (a: "reminder" | "holdout") => {
    const xs = m.reminders.filter((r) => r.arm === a);
    const delivered = xs.filter((r) => r.delivered > 0).length;
    return {
      assigned: xs.length,
      withdrawn: xs.filter((r) => r.withdrawn_at).length,
      matured: xs.filter((r) => asOf.getTime() - r.assigned_at.getTime() >= windowDays * DAY).length,
      scheduled: xs.reduce((s, r) => s + r.scheduled, 0),
      delivered,
      cancelled: xs.reduce((s, r) => s + r.cancelled, 0),
      clicked: xs.filter((r) => r.first_click_at).length,
      ctr: pct(xs.filter((r) => r.first_click_at).length, delivered),
      leakage: a === "holdout" ? xs.reduce((s, r) => s + r.scheduled, 0) : 0, // must be 0 (also enforced in the schema)
    };
  };
  const arms = { reminder: arm("reminder"), holdout: arm("holdout") };
  const expected = (m.programme?.reminder_arm_pct ?? 50) / 100;
  const srm = sampleRatioCheck(arms.reminder.assigned, arms.holdout.assigned, expected);
  const neededPerArm = sampleSizePerGroup(m.settings.baseline_repeat_rate, m.settings.target_repeat_rate, m.settings.alpha, m.settings.power);
  const minArm = Math.min(arms.reminder.matured, arms.holdout.matured);

  // Outcome: verified per-arm reports only, and only inside the repeat read window.
  const per = (a: string) => m.orderReports.filter((r) => r.arm === a && r.repeat_customers != null && r.group_size);
  const rep = per("reminder"), hold = per("holdout");
  let outcome: null | { reminderRate: number; holdoutRate: number; diff: number; ciLow: number; ciHigh: number; p: number; nReminder: number; nHoldout: number; underpowered: boolean } = null;
  let outcomeReason = "";
  if (!m.orderReports.length) outcomeReason = "Outcome unavailable: no verified per-arm order reports (per-group coupon codes or order integration). Only delivery and clicks can be shown.";
  else if (!rep.length || !hold.length) outcomeReason = "Outcome unavailable: verified reports exist but not for BOTH arms with group sizes.";
  else if (!repeatUnlocked(clock.phase)) outcomeReason = `Outcome locked until month ${m.settings.repeat_read_from_months} (${clock.repeatReadFrom}). Repeat purchase needs a 6–9 month horizon.`;
  else {
    const x1 = rep.reduce((s, r) => s + (r.repeat_customers ?? 0), 0), n1 = rep.reduce((s, r) => s + (r.group_size ?? 0), 0);
    const x2 = hold.reduce((s, r) => s + (r.repeat_customers ?? 0), 0), n2 = hold.reduce((s, r) => s + (r.group_size ?? 0), 0);
    const t = twoProportion(x1, n1, x2, n2);
    outcome = { reminderRate: t.p1, holdoutRate: t.p2, diff: t.diff, ciLow: t.ciLow, ciHigh: t.ciHigh, p: t.p, nReminder: n1, nHoldout: n2, underpowered: Math.min(n1, n2) < neededPerArm };
  }
  if (!outcome && !outcomeReason) outcomeReason = "Outcome unavailable.";
  return {
    clock, arms, windowDays,
    balance: { reminderShare: srm.share, expectedShare: expected, p: srm.p, ok: !(srm.p < 0.01) },
    power: { neededPerArm, maturedPerArm: minArm, progress: Number.isFinite(neededPerArm) ? Math.min(1, minArm / neededPerArm) : NaN,
      alternative: sampleSizePerGroup(m.settings.baseline_repeat_rate, 0.4, m.settings.alpha, m.settings.power) },
    outcome, outcomeReason,
    minN: MIN_N,
  };
}

/** Questions that would compare self-selected scanners with non-scanners are refused with this explanation. */
export const NON_CAUSAL_COMPARISON_NOTE =
  "GOAT cannot measure QR impact by comparing people who scanned with people who did not: scanners choose to scan and are likely more engaged buyers, so any difference would mix the effect of the QR with who they are. QR vs non-QR stock by dark store is also not controllable, because platforms pool inventory. The clean comparison is the randomised reminder holdout among customers who opted in.";
