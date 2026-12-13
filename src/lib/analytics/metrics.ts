/**
 * Every number in the dashboard, the insight engine and the copilot comes from these functions.
 * Each result carries its sample size so the UI can say "preliminary" when n is small.
 */
import { CATALOG } from "@/content/catalog";
import {
  CHANNEL_LABEL, CONCERN_LABEL, DURATION_LABEL, EASE_LABEL, IMPROVEMENT_LABEL, THEME_LABEL, TREATMENT_LABEL, WASH_LABEL,
} from "@/lib/domain";
import type { Facts, FeedbackFact } from "./data";
import { MIN_N, confidenceFor, pct, round, summarize, twoProportion, welch, wilson } from "./stats";

const DAY = 86_400_000;
export const productName = (id: string) => CATALOG.find((p) => p.id === id)?.name ?? id;
const countBy = <T,>(xs: T[], key: (x: T) => string | null | undefined) => {
  const m = new Map<string, number>();
  for (const x of xs) {
    const k = key(x);
    if (k == null) continue;
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
};
const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;

/* ---------------- Overview ---------------- */
export const FEEDBACK_ELIGIBLE_DAYS = 21;

export function overview(f: Facts) {
  const customers = f.customers.length;
  const scans = f.scans.length;
  const profiled = f.customers.filter((c) => c.has_profile).length;
  const eligible = f.customers.filter((c) => c.first_scan_at && f.asOf.getTime() - c.first_scan_at.getTime() >= FEEDBACK_ELIGIBLE_DAYS * DAY);
  const gaveFeedback = new Set(f.feedback.map((x) => x.customer_id));
  const eligibleWithFb = eligible.filter((c) => gaveFeedback.has(c.customer_id)).length;
  const scores = f.feedback.map((x) => x.satisfaction_score).filter((x): x is number => x != null);
  const sat = summarize(scores);
  const concern = top(countBy(f.customers, (c) => c.primary_concern));
  const product = top(countBy(f.scans, (s) => s.product_id));
  return {
    scans,
    customers,
    feedbackCount: f.feedback.length,
    profileRate: { value: pct(profiled, customers), num: profiled, den: customers },
    feedbackRate: { value: pct(eligibleWithFb, eligible.length), num: eligibleWithFb, den: eligible.length },
    satisfaction: { mean: sat.mean, n: sat.n, ciLow: sat.ciLow, ciHigh: sat.ciHigh },
    topConcern: concern ? { code: concern[0], label: CONCERN_LABEL[concern[0] as keyof typeof CONCERN_LABEL] ?? concern[0], share: pct(concern[1], profiled), n: concern[1] } : null,
    topProduct: product ? { id: product[0], label: productName(product[0]), share: pct(product[1], scans), n: product[1] } : null,
    followUpOptIn: { value: pct(f.customers.filter((c) => c.follow_up_opt_in).length, customers), num: f.customers.filter((c) => c.follow_up_opt_in).length, den: customers },
    marketingOptIn: { value: pct(f.customers.filter((c) => c.marketing_opt_in).length, customers), num: f.customers.filter((c) => c.marketing_opt_in).length, den: customers },
    asOf: f.asOf.toISOString(),
    window: dataWindow(f),
  };
}

export function dataWindow(f: Facts) {
  const ts = [...f.scans.map((s) => s.scanned_at.getTime()), ...f.feedback.map((x) => x.submitted_at.getTime())];
  if (!ts.length) return null;
  return { from: new Date(Math.min(...ts)).toISOString().slice(0, 10), to: new Date(Math.max(...ts)).toISOString().slice(0, 10) };
}

export function dataSourceMix(f: Facts) {
  const m = countBy(f.customers, (c) => c.data_source);
  return { synthetic: m.get("synthetic") ?? 0, demo_entry: m.get("demo_entry") ?? 0, live: m.get("live") ?? 0 };
}

const weekStart = (t: Date) => {
  const d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};
export function weeklySeries(f: Facts) {
  const scans = countBy(f.scans, (s) => weekStart(s.scanned_at));
  const fb = countBy(f.feedback, (x) => weekStart(x.submitted_at));
  const weeks = [...new Set([...scans.keys(), ...fb.keys()])].sort();
  return weeks.map((w) => ({ week: w, scans: scans.get(w) ?? 0, feedback: fb.get(w) ?? 0 }));
}

/* ---------------- Customer intelligence ---------------- */
export function distribution(f: Facts, dim: "primary_concern" | "hair_type" | "hair_texture" | "wash_frequency" | "product" | "channel" | "hair_treatment") {
  let m: Map<string, number>;
  let den: number;
  if (dim === "product") {
    m = countBy(f.scans, (s) => s.product_id);
    den = f.scans.length;
  } else if (dim === "channel") {
    m = countBy(f.scans, (s) => s.channel);
    den = f.scans.length;
  } else if (dim === "hair_treatment") {
    m = new Map();
    const answered = f.customers.filter((c) => c.hair_treatments.length);
    for (const c of answered) for (const t of c.hair_treatments) m.set(t, (m.get(t) ?? 0) + 1);
    den = answered.length;
  } else {
    m = countBy(f.customers, (c) => c[dim]);
    den = [...m.values()].reduce((a, b) => a + b, 0);
  }
  return [...m.entries()]
    .map(([key, n]) => ({ key, label: dimLabel(dim, key), n, share: pct(n, den) }))
    .sort((a, b) => b.n - a.n)
    .map((r) => ({ ...r, den }));
}

export function dimLabel(dim: string, key: string): string {
  switch (dim) {
    case "primary_concern": return CONCERN_LABEL[key as keyof typeof CONCERN_LABEL] ?? key;
    case "product": return productName(key);
    case "channel": return CHANNEL_LABEL[key] ?? key;
    case "hair_treatment": return TREATMENT_LABEL[key as keyof typeof TREATMENT_LABEL] ?? key;
    case "wash_frequency": return WASH_LABEL[key as keyof typeof WASH_LABEL] ?? key;
    case "ease_of_use": return EASE_LABEL[key as keyof typeof EASE_LABEL] ?? key;
    case "usage_duration": return DURATION_LABEL[key as keyof typeof DURATION_LABEL] ?? key;
    case "perceived_improvement": return IMPROVEMENT_LABEL[key as keyof typeof IMPROVEMENT_LABEL] ?? key;
    case "theme": return THEME_LABEL[key as keyof typeof THEME_LABEL] ?? key;
    default: return key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, " ");
  }
}

/** Concern x product cross-tab, based on each customer's primary concern and the products they scanned. */
export function concernByProduct(f: Facts) {
  const concernOf = new Map(f.customers.map((c) => [c.customer_id, c.primary_concern]));
  const cells = new Map<string, Map<string, Set<string>>>();
  for (const s of f.scans) {
    const c = concernOf.get(s.customer_id);
    if (!c) continue;
    if (!cells.has(s.product_id)) cells.set(s.product_id, new Map());
    const row = cells.get(s.product_id)!;
    if (!row.has(c)) row.set(c, new Set());
    row.get(c)!.add(s.customer_id);
  }
  const products = CATALOG.map((p) => p.id).filter((id) => cells.has(id));
  const concerns = Object.keys(CONCERN_LABEL);
  return {
    concerns: concerns.map((c) => ({ key: c, label: dimLabel("primary_concern", c) })),
    rows: products.map((p) => {
      const row = cells.get(p)!;
      const total = [...row.values()].reduce((a, s) => a + s.size, 0);
      return {
        product: p,
        label: productName(p),
        total,
        cells: concerns.map((c) => ({ concern: c, n: row.get(c)?.size ?? 0, share: pct(row.get(c)?.size ?? 0, total) })),
      };
    }),
  };
}

/** Month-by-month concern mix of NEW customers (by first scan). */
export function concernMixOverTime(f: Facts) {
  const months = [...new Set(f.customers.map((c) => c.cohort).filter(Boolean) as string[])].sort();
  return months.map((m) => {
    const cs = f.customers.filter((c) => c.cohort === m && c.primary_concern);
    const counts = countBy(cs, (c) => c.primary_concern);
    return { month: m, n: cs.length, ...Object.fromEntries([...counts.entries()].map(([k, v]) => [k, pct(v, cs.length)])) };
  });
}

export function cohortTable(f: Facts) {
  const gave = new Set(f.feedback.map((x) => x.customer_id));
  const months = [...new Set(f.customers.map((c) => c.cohort).filter(Boolean) as string[])].sort();
  return months.map((m) => {
    const cs = f.customers.filter((c) => c.cohort === m);
    const eligible = cs.filter((c) => f.asOf.getTime() - c.first_scan_at!.getTime() >= FEEDBACK_ELIGIBLE_DAYS * DAY);
    const fb = f.feedback.filter((x) => x.cohort === m);
    const scores = fb.map((x) => x.satisfaction_score).filter((x): x is number => x != null);
    const intent = fb.filter((x) => x.repurchase_intent);
    return {
      cohort: m,
      customers: cs.length,
      profileRate: pct(cs.filter((c) => c.has_profile).length, cs.length),
      followUpOptIn: pct(cs.filter((c) => c.follow_up_opt_in).length, cs.length),
      feedbackRate: pct(eligible.filter((c) => gave.has(c.customer_id)).length, eligible.length),
      eligible: eligible.length,
      feedbackN: fb.length,
      satisfaction: summarize(scores).mean,
      positiveIntent: pct(intent.filter((x) => x.repurchase_intent === "definitely" || x.repurchase_intent === "probably").length, intent.length),
      intentN: intent.length,
    };
  });
}

/** Engagement by segment: share of customers who engaged beyond the routine (expanded a step, read education, gave feedback). */
export function engagementBySegment(f: Facts, dim: "primary_concern" | "hair_type" | "channel") {
  const engaged = new Set(
    f.events.filter((e) => ["routine_step_expanded", "education_viewed", "conditioner_info_viewed", "feedback_submitted"].includes(e.event_type)).map((e) => e.customer_id),
  );
  const firstChannel = new Map<string, string>();
  for (const s of f.scans) if (!firstChannel.has(s.customer_id)) firstChannel.set(s.customer_id, s.channel);
  const key = (c: (typeof f.customers)[number]) => (dim === "channel" ? firstChannel.get(c.customer_id) ?? null : c[dim]);
  const groups = new Map<string, { n: number; e: number }>();
  for (const c of f.customers) {
    const k = key(c);
    if (!k) continue;
    const g = groups.get(k) ?? { n: 0, e: 0 };
    g.n++;
    if (engaged.has(c.customer_id)) g.e++;
    groups.set(k, g);
  }
  return [...groups.entries()]
    .map(([k, g]) => ({ key: k, label: dimLabel(dim, k), n: g.n, rate: pct(g.e, g.n), ci: wilson(g.e, g.n), preliminary: g.n < MIN_N }))
    .sort((a, b) => b.rate - a.rate);
}

/* ---------------- Satisfaction ---------------- */
export const SAT_DIMS = ["product", "primary_concern", "hair_type", "hair_texture", "hair_treatment", "wash_frequency", "ease_of_use", "usage_duration", "perceived_improvement", "channel", "cohort"] as const;
export type SatDim = (typeof SAT_DIMS)[number];
export const SAT_DIM_LABEL: Record<SatDim, string> = {
  product: "Product", primary_concern: "Primary hair concern", hair_type: "Hair type", hair_texture: "Hair texture",
  hair_treatment: "Hair treatment", wash_frequency: "Wash frequency", ease_of_use: "Ease of use (usage experience)",
  usage_duration: "Time using product", perceived_improvement: "Perceived improvement", channel: "Stock channel", cohort: "First-scan cohort",
};

export function feedbackKeys(x: FeedbackFact, dim: SatDim): string[] {
  switch (dim) {
    case "product": return [x.product_id];
    case "hair_treatment": return x.hair_treatments;
    case "channel": return [x.channel];
    default: {
      const v = x[dim as keyof FeedbackFact];
      return v == null ? [] : [String(v)];
    }
  }
}

export type SatRow = {
  key: string; label: string; n: number; mean: number; ciLow: number; ciHigh: number;
  topBox: number; dist: number[]; diffVsRest: number; p: number; restN: number;
  status: "insufficient" | "investigate_lower" | "investigate_higher" | "no_clear_difference";
};
export function satisfactionBy(f: Facts, dim: SatDim): SatRow[] {
  const scored = f.feedback.filter((x) => x.satisfaction_score != null);
  const groups = new Map<string, FeedbackFact[]>();
  for (const x of scored) for (const k of feedbackKeys(x, dim)) groups.set(k, [...(groups.get(k) ?? []), x]);
  return [...groups.entries()]
    .map(([key, xs]) => {
      const scores = xs.map((x) => x.satisfaction_score!);
      const ids = new Set(xs.map((x) => x.feedback_id));
      const rest = scored.filter((x) => !ids.has(x.feedback_id)).map((x) => x.satisfaction_score!);
      const s = summarize(scores);
      const w = rest.length >= 2 && scores.length >= 2 ? welch(scores, rest) : { diff: NaN, p: NaN };
      const status: SatRow["status"] =
        s.n < MIN_N || rest.length < MIN_N ? "insufficient"
        : w.p < 0.05 ? (w.diff < 0 ? "investigate_lower" : "investigate_higher")
        : "no_clear_difference";
      return {
        key, label: dimLabel(dim, key), n: s.n, mean: s.mean, ciLow: s.ciLow, ciHigh: s.ciHigh,
        topBox: pct(scores.filter((v) => v >= 4).length, scores.length),
        dist: [1, 2, 3, 4, 5].map((v) => scores.filter((x) => x === v).length),
        diffVsRest: w.diff, p: w.p, restN: rest.length, status,
      };
    })
    .sort((a, b) => b.n - a.n);
}

export function satisfactionTrend(f: Facts) {
  const m = new Map<string, number[]>();
  for (const x of f.feedback) if (x.satisfaction_score != null) {
    const k = x.submitted_at.toISOString().slice(0, 7);
    m.set(k, [...(m.get(k) ?? []), x.satisfaction_score]);
  }
  return [...m.entries()].sort().map(([month, xs]) => ({ month, ...summarize(xs) }));
}

export function intentBy(f: Facts, dim: "product" | "channel") {
  const g = new Map<string, FeedbackFact[]>();
  for (const x of f.feedback) if (x.repurchase_intent) {
    const k = dim === "product" ? x.product_id : x.channel;
    g.set(k, [...(g.get(k) ?? []), x]);
  }
  return [...g.entries()].map(([key, xs]) => {
    const pos = xs.filter((x) => x.repurchase_intent === "definitely" || x.repurchase_intent === "probably").length;
    return { key, label: dimLabel(dim, key), n: xs.length, positive: pct(pos, xs.length), ci: wilson(pos, xs.length), preliminary: xs.length < MIN_N };
  }).sort((a, b) => b.n - a.n);
}

/* ---------------- Feedback themes ---------------- */
export function themeSummary(f: Facts) {
  const withText = f.feedback.filter((x) => x.positive_feedback || x.improvement_feedback);
  const all = new Map<string, { mentions: number; negative: number; products: Map<string, number> }>();
  for (const x of withText) {
    for (const t of x.themes) {
      if (t === "other") continue;
      const r = all.get(t) ?? { mentions: 0, negative: 0, products: new Map() };
      r.mentions++;
      if (x.negative_themes.includes(t)) r.negative++;
      r.products.set(x.product_id, (r.products.get(x.product_id) ?? 0) + 1);
      all.set(t, r);
    }
  }
  return {
    withText: withText.length,
    total: f.feedback.length,
    sentiment: Object.fromEntries(countBy(withText, (x) => x.sentiment)),
    highSeverity: f.feedback.filter((x) => x.severity === "high").length,
    themes: [...all.entries()]
      .map(([key, r]) => ({
        key, label: dimLabel("theme", key), mentions: r.mentions, negative: r.negative, positive: r.mentions - r.negative,
        share: pct(r.mentions, withText.length), negativeShare: pct(r.negative, r.mentions),
        topProduct: top(r.products)?.[0] ?? null,
      }))
      .sort((a, b) => b.mentions - a.mentions),
  };
}

/** Monthly share of text feedback raising each theme as a problem. */
export function themeTrend(f: Facts, themes: string[]) {
  const withText = f.feedback.filter((x) => x.positive_feedback || x.improvement_feedback);
  const months = [...new Set(withText.map((x) => x.submitted_at.toISOString().slice(0, 7)))].sort();
  return months.map((m) => {
    const xs = withText.filter((x) => x.submitted_at.toISOString().slice(0, 7) === m);
    return { month: m, n: xs.length, ...Object.fromEntries(themes.map((t) => [t, pct(xs.filter((x) => x.negative_themes.includes(t)).length, xs.length)])) };
  });
}

/** Themes whose complaint rate rose in the last 30 days vs the 60 days before. */
export function emergingThemes(f: Facts, recentDays = 30, baselineDays = 60) {
  const end = f.asOf.getTime();
  const withText = f.feedback.filter((x) => x.positive_feedback || x.improvement_feedback);
  const recent = withText.filter((x) => x.submitted_at.getTime() > end - recentDays * DAY);
  const base = withText.filter((x) => x.submitted_at.getTime() <= end - recentDays * DAY && x.submitted_at.getTime() > end - (recentDays + baselineDays) * DAY);
  const themes = new Set(withText.flatMap((x) => x.negative_themes));
  return {
    recentN: recent.length, baselineN: base.length,
    recentWindow: { from: new Date(end - recentDays * DAY).toISOString().slice(0, 10), to: new Date(end).toISOString().slice(0, 10) },
    baselineWindow: { from: new Date(end - (recentDays + baselineDays) * DAY).toISOString().slice(0, 10), to: new Date(end - recentDays * DAY).toISOString().slice(0, 10) },
    rows: [...themes].map((t) => {
      const x1 = recent.filter((x) => x.negative_themes.includes(t)).length;
      const x2 = base.filter((x) => x.negative_themes.includes(t)).length;
      const test = recent.length && base.length ? twoProportion(x1, recent.length, x2, base.length) : null;
      return { key: t, label: dimLabel("theme", t), recent: x1, baseline: x2, recentRate: pct(x1, recent.length), baselineRate: pct(x2, base.length), diff: test?.diff ?? NaN, p: test?.p ?? NaN };
    }).sort((a, b) => (b.diff || 0) - (a.diff || 0)),
  };
}

/* ---------------- Engagement funnel ---------------- */
export function funnelByChannel(f: Facts) {
  const firstChannel = new Map<string, string>();
  for (const s of f.scans) if (!firstChannel.has(s.customer_id)) firstChannel.set(s.customer_id, s.channel);
  const evs = new Map<string, Set<string>>();
  for (const e of f.events) {
    if (!evs.has(e.customer_id)) evs.set(e.customer_id, new Set());
    evs.get(e.customer_id)!.add(e.event_type);
  }
  const gave = new Set(f.feedback.map((x) => x.customer_id));
  const channels = [...new Set(firstChannel.values())];
  const row = (cs: typeof f.customers, key: string, label: string) => {
    const n = cs.length;
    const has = (t: string) => cs.filter((c) => evs.get(c.customer_id)?.has(t)).length;
    const eligible = cs.filter((c) => c.first_scan_at && f.asOf.getTime() - c.first_scan_at.getTime() >= FEEDBACK_ELIGIBLE_DAYS * DAY);
    return {
      key, label, n,
      steps: [
        { step: "Scanned", n },
        { step: "Profile completed", n: cs.filter((c) => c.has_profile).length },
        { step: "Routine viewed", n: has("routine_viewed") },
        { step: "Opted into follow-up", n: cs.filter((c) => c.follow_up_opt_in).length },
      ],
      feedbackRateEligible: pct(eligible.filter((c) => gave.has(c.customer_id)).length, eligible.length),
      eligible: eligible.length,
    };
  };
  return [
    row(f.customers, "all", "All channels"),
    ...channels.map((ch) => row(f.customers.filter((c) => firstChannel.get(c.customer_id) === ch), ch, dimLabel("channel", ch))),
  ];
}

/* ---------------- Conditioner attachment (PROXY) ---------------- */
/**
 * QR-based proxy: share of customers who scanned a GOAT shampoo and also scanned the conditioner.
 * This is NOT conditioner units per 100 shampoo units (that needs order/sell-out data).
 */
export function conditionerProxy(f: Facts) {
  const byCustomer = new Map<string, Set<string>>();
  for (const s of f.scans) {
    if (!byCustomer.has(s.customer_id)) byCustomer.set(s.customer_id, new Set());
    byCustomer.get(s.customer_id)!.add(s.product_id);
  }
  const shampooers = [...byCustomer.entries()].filter(([, ps]) => ps.has("bond-repair-shampoo") || ps.has("rosemary-hairfall-shampoo"));
  const both = shampooers.filter(([, ps]) => ps.has("bond-repair-conditioner")).length;
  const shampooScans = f.scans.filter((s) => s.product_id === "bond-repair-shampoo" || s.product_id === "rosemary-hairfall-shampoo").length;
  const condScans = f.scans.filter((s) => s.product_id === "bond-repair-conditioner").length;
  const firstChannel = new Map<string, string>();
  for (const s of f.scans) if (!firstChannel.has(s.customer_id)) firstChannel.set(s.customer_id, s.channel);
  const byChannel = new Map<string, { n: number; both: number }>();
  for (const [c, ps] of shampooers) {
    const ch = firstChannel.get(c) ?? "other";
    const g = byChannel.get(ch) ?? { n: 0, both: 0 };
    g.n++;
    if (ps.has("bond-repair-conditioner")) g.both++;
    byChannel.set(ch, g);
  }
  return {
    shampooCustomers: shampooers.length,
    alsoConditioner: both,
    coRegistrationRate: pct(both, shampooers.length),
    ci: wilson(both, shampooers.length),
    conditionerScansPer100ShampooScans: shampooScans ? round((condScans / shampooScans) * 100, 1) : NaN,
    shampooScans, condScans,
    byChannel: [...byChannel.entries()].map(([k, g]) => ({ key: k, label: dimLabel("channel", k), n: g.n, rate: pct(g.both, g.n), preliminary: g.n < MIN_N })),
  };
}

/* ---------------- In-product experiment readout ---------------- */
export const CONVERSION_WINDOW_DAYS = 42;
export function experimentReadout(f: Facts, experimentId: string) {
  const exposures = new Map<string, { variant: "control" | "test"; t: number }>();
  for (const e of f.events) {
    if (e.event_type !== "experiment_exposure" || e.experiment_id !== experimentId || !e.variant) continue;
    if (!exposures.has(e.customer_id)) exposures.set(e.customer_id, { variant: e.variant, t: e.occurred_at.getTime() });
  }
  const infoViewed = new Set(f.events.filter((e) => e.event_type === "conditioner_info_viewed" && e.experiment_id === experimentId).map((e) => e.customer_id));
  const condScanTimes = new Map<string, number[]>();
  for (const s of f.scans) if (s.product_id === "bond-repair-conditioner") condScanTimes.set(s.customer_id, [...(condScanTimes.get(s.customer_id) ?? []), s.scanned_at.getTime()]);

  const arm = (v: "control" | "test") => {
    const xs = [...exposures.entries()].filter(([, x]) => x.variant === v);
    const matured = xs.filter(([, x]) => f.asOf.getTime() - x.t >= CONVERSION_WINDOW_DAYS * DAY);
    const converted = matured.filter(([c, x]) => (condScanTimes.get(c) ?? []).some((t) => t > x.t && t - x.t <= CONVERSION_WINDOW_DAYS * DAY)).length;
    return {
      exposed: xs.length,
      infoViewed: xs.filter(([c]) => infoViewed.has(c)).length,
      matured: matured.length,
      converted,
    };
  };
  const control = arm("control"), test = arm("test");
  const info = control.exposed && test.exposed ? twoProportion(test.infoViewed, test.exposed, control.infoViewed, control.exposed) : null;
  const conv = control.matured && test.matured ? twoProportion(test.converted, test.matured, control.converted, control.matured) : null;
  return {
    control, test,
    infoView: info && { control: info.p2, test: info.p1, diff: info.diff, ciLow: info.ciLow, ciHigh: info.ciHigh, p: info.p },
    conditionerCoRegistration: conv && { control: conv.p2, test: conv.p1, diff: conv.diff, ciLow: conv.ciLow, ciHigh: conv.ciHigh, p: conv.p },
    confidence: conv ? confidenceFor(conv.p, Math.min(control.matured, test.matured)) : ("preliminary" as const),
    windowDays: CONVERSION_WINDOW_DAYS,
  };
}

/* ---------------- Drilldown ---------------- */
export function drilldown(f: Facts, dim: SatDim | "theme", value: string) {
  const xs = dim === "theme" ? f.feedback.filter((x) => x.themes.includes(value)) : f.feedback.filter((x) => feedbackKeys(x, dim).includes(value));
  const scores = xs.map((x) => x.satisfaction_score).filter((x): x is number => x != null);
  const negThemes = new Map<string, number>();
  for (const x of xs) for (const t of x.negative_themes) negThemes.set(t, (negThemes.get(t) ?? 0) + 1);
  const liked = new Map<string, number>();
  for (const x of xs) for (const t of x.liked_most) liked.set(t, (liked.get(t) ?? 0) + 1);
  const improve = new Map<string, number>();
  for (const x of xs) for (const t of x.improvement_areas) improve.set(t, (improve.get(t) ?? 0) + 1);
  const sorted = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]);
  return {
    n: xs.length,
    satisfaction: summarize(scores),
    sentiment: Object.fromEntries(countBy(xs, (x) => x.sentiment)),
    negativeThemes: sorted(negThemes).map(([k, n]) => ({ key: k, label: dimLabel("theme", k), n })),
    liked: sorted(liked), improve: sorted(improve),
    ids: xs.map((x) => x.feedback_id),
  };
}
