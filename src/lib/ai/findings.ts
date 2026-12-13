/**
 * Statistical findings: the evidence layer under every AI insight.
 * Findings are computed deterministically from the database. The observation sentence is
 * rendered here, from these numbers, so no model ever writes a statistic.
 */
import type { Facts } from "@/lib/analytics/data";
import {
  SAT_DIM_LABEL, conditionerProxy, dataWindow, dimLabel, emergingThemes, experimentReadout, intentBy, productName,
  satisfactionBy, themeSummary, type SatDim,
} from "@/lib/analytics/metrics";
import { applyFilters } from "@/lib/analytics/filters";
import { FDR_Q, MIN_N, benjaminiHochberg, confidenceFor, round, twoProportion, type Confidence } from "@/lib/analytics/stats";
import { holdoutReadout, type MeasurementData } from "@/lib/analytics/measurement";
import type { MeasurementLevel } from "@/lib/domain";

export type FindingType =
  | "satisfaction_gap" | "negative_theme" | "emerging_theme" | "safety_signal" | "intent_gap" | "experiment_readout" | "attach_proxy" | "holdout_status";

const LEVEL: Record<FindingType, MeasurementLevel> = {
  satisfaction_gap: "feedback", negative_theme: "feedback", emerging_theme: "feedback", safety_signal: "feedback",
  intent_gap: "feedback", experiment_readout: "engagement", attach_proxy: "engagement", holdout_status: "incrementality",
};
export const levelOf = (t: FindingType) => LEVEL[t];

export type Finding = {
  key: string;
  type: FindingType;
  title: string;
  observation: string;
  evidence: Record<string, number | string>;
  sampleSize: number;
  confidence: Confidence;
  window: { from: string; to: string } | null;
  context: Record<string, string>;
  priority: number;
  level?: MeasurementLevel;
};

const fmt = (x: number, dp = 2) => round(x, dp).toFixed(dp);
const pc = (x: number) => `${Math.round(x * 100)}%`;

export function computeFindings(
  facts: Facts,
  opts: { experiments?: { id: string; name: string; status: string; surface?: string | null }[]; measurement?: MeasurementData } = {},
): Finding[] {
  const out: Finding[] = [];
  const window = dataWindow(facts);

  /* 1. Satisfaction gaps within each product (BH-corrected across every segment tested) */
  // Two pre-declared test families, each with its own false-discovery correction:
  //  confirmatory = dimensions the product was designed to learn about;
  //  exploratory  = optional answers (second concern, region), reported with confidence capped at "low".
  const FAMILIES: { name: "confirmatory" | "exploratory"; dims: SatDim[] }[] = [
    { name: "confirmatory", dims: ["primary_concern", "ease_of_use", "usage_duration", "channel"] },
    { name: "exploratory", dims: ["secondary_concern", "postal_region"] },
  ];
  const productIds = [...new Set(facts.feedback.map((x) => x.product_id))];
  const tested: { pid: string; dim: SatDim; family: "confirmatory" | "exploratory"; r: ReturnType<typeof satisfactionBy>[number] }[] = [];
  for (const fam of FAMILIES) for (const pid of productIds) {
    const pf = applyFilters(facts, { product: pid });
    if (pf.feedback.filter((x) => x.satisfaction_score != null).length < MIN_N) continue;
    for (const dim of fam.dims) for (const r of satisfactionBy(pf, dim)) if (r.n >= 15 && r.restN >= 15 && Number.isFinite(r.p)) tested.push({ pid, dim, family: fam.name, r });
  }
  const satQ = new Array<number>(tested.length).fill(NaN);
  for (const fam of FAMILIES) {
    const idx = tested.map((t, i) => (t.family === fam.name ? i : -1)).filter((i) => i >= 0);
    benjaminiHochberg(idx.map((i) => tested[i].r.p)).forEach((q, k) => (satQ[idx[k]] = q));
  }
  tested.forEach(({ pid, dim, r, family }, i) => {
    const q = satQ[i];
    const familySize = tested.filter((t) => t.family === family).length;
    // "watch" tier: strong raw signal that narrowly misses the corrected threshold -> early signal, preliminary.
    const watch = !(q < FDR_Q) && r.p < 0.01 && q < 0.2 && family === "confirmatory";
    if ((!(q < FDR_Q) && !watch) || Math.abs(r.diffVsRest) < 0.25) return;
    const dir = r.diffVsRest < 0 ? "lower" : "higher";
    const restMean = r.mean - r.diffVsRest;
    const segment = dim === "primary_concern" ? `customers whose main concern is ${r.label.toLowerCase()}`
      : dim === "ease_of_use" ? `customers who found it "${r.label.toLowerCase()}" to use`
      : dim === "usage_duration" ? `customers who had used it for ${r.label.toLowerCase()}`
      : dim === "channel" ? `customers whose pack came from ${r.label} stock`
      : dim === "secondary_concern" ? `customers whose second concern is ${r.label.toLowerCase()}`
      : dim === "postal_region" ? `customers in postal region ${r.label}`
      : `customers in the "${r.label}" group`;
    const short = dim === "primary_concern" ? `main concern "${r.label}"`
      : dim === "ease_of_use" ? `ease of use "${r.label}"`
      : dim === "usage_duration" ? `used for ${r.label.toLowerCase()}`
      : dim === "channel" ? `${r.label} stock`
      : dim === "secondary_concern" ? `second concern "${r.label}"`
      : dim === "postal_region" ? `region ${r.label}`
      : r.label;
    out.push({
      key: `sat:${pid}:${dim}:${r.key}`,
      type: "satisfaction_gap",
      title: `${watch ? "Early signal (not yet significant): " : ""}${productName(pid)}: ${dir} satisfaction, ${short}`,
      observation: `Among ${productName(pid)} feedback, ${segment} gave an average satisfaction of ${fmt(r.mean)} out of 5 (n=${r.n}), ${fmt(Math.abs(r.diffVsRest))} points ${dir} than other ${productName(pid)} respondents (${fmt(restMean)}, n=${r.restN}; Welch p=${fmt(r.p, 3)}, false-discovery-adjusted q=${fmt(q, 3)} across ${familySize} ${family} segment tests).`,
      evidence: { segment_mean: round(r.mean), segment_n: r.n, rest_mean: round(restMean), rest_n: r.restN, difference: round(r.diffVsRest), p_value: round(r.p, 3), q_value: round(q, 3), tests_run: familySize, top_box_share: round(r.topBox) },
      sampleSize: r.n + r.restN,
      confidence: r.n < MIN_N || watch ? "preliminary" : family === "exploratory" ? "low" : confidenceFor(q, Math.min(r.n, r.restN)),
      window,
      context: { product: pid, productName: productName(pid), dimension: dim, dimensionLabel: SAT_DIM_LABEL[dim], value: r.key, valueLabel: r.label, direction: dir, family, watch: watch ? "yes" : "no" },
      priority: Math.abs(r.diffVsRest) * Math.sqrt(r.n) * (dim === "primary_concern" || dim === "ease_of_use" ? 1.3 : 1) * (watch ? 0.8 : 1),
      level: "feedback",
    });
  });

  /* 2. Top complaint themes per product */
  for (const pid of productIds) {
    const pf = applyFilters(facts, { product: pid });
    const ts = themeSummary(pf);
    for (const t of ts.themes.filter((t) => t.negative >= 8 && t.negative / ts.withText >= 0.1).slice(0, 2)) {
      out.push({
        key: `theme:${pid}:${t.key}`,
        type: "negative_theme",
        title: `${productName(pid)}: "${t.label}" is a recurring complaint`,
        observation: `${t.negative} of ${ts.withText} ${productName(pid)} feedback responses with written comments (${pc(t.negative / ts.withText)}) raise "${t.label.toLowerCase()}" as a problem.`,
        evidence: { complaints: t.negative, responses_with_text: ts.withText, complaint_share: round(t.negative / ts.withText), positive_mentions: t.positive },
        sampleSize: ts.withText,
        confidence: ts.withText < MIN_N ? "preliminary" : t.negative >= 20 ? "high" : "medium",
        window,
        context: { product: pid, productName: productName(pid), theme: t.key, themeLabel: t.label },
        priority: t.negative * 0.6,
      });
    }
  }

  /* 3. Emerging complaint themes (last 30 days vs prior 60), overall and per product, BH-corrected */
  const scopes: { pid: string | null; em: ReturnType<typeof emergingThemes> }[] = [{ pid: null, em: emergingThemes(facts) }];
  for (const pid of productIds) scopes.push({ pid, em: emergingThemes(applyFilters(facts, { product: pid })) });
  const emTests = scopes.flatMap(({ pid, em }) =>
    em.recentN >= 10 && em.baselineN >= 10 ? em.rows.filter((r) => Number.isFinite(r.p)).map((r) => ({ pid, em, r })) : []);
  const emQ = benjaminiHochberg(emTests.map((x) => x.r.p));
  const emergingSeen = new Set<string>();
  emTests.forEach(({ pid, em, r }, i) => {
    const significant = emQ[i] < FDR_Q;
    const watch = !significant && r.p < 0.1;
    if ((!significant && !watch) || r.diff <= 0 || r.recent < 5 || emergingSeen.has(r.key)) return;
    emergingSeen.add(r.key);
    const scope = pid ? `${productName(pid)} written feedback` : "written feedback";
    out.push({
      key: `emerging:${r.key}${pid ? `:${pid}` : ""}`,
      type: "emerging_theme",
      title: `${watch ? "Early signal (not yet significant)" : "Rising complaints"}: ${r.label.toLowerCase()}${pid ? ` (${productName(pid)})` : ""}`,
      observation: `"${r.label}" complaints appear in ${pc(r.recentRate)} of ${scope} in the last 30 days (${r.recent} of ${em.recentN}), up from ${pc(r.baselineRate)} in the previous 60 days (${r.baseline} of ${em.baselineN}; p=${fmt(r.p, 3)}, false-discovery-adjusted q=${fmt(emQ[i], 3)}).`,
      evidence: { recent_mentions: r.recent, recent_n: em.recentN, recent_rate: round(r.recentRate), baseline_mentions: r.baseline, baseline_n: em.baselineN, baseline_rate: round(r.baselineRate), p_value: round(r.p, 3), q_value: round(emQ[i], 3) },
      sampleSize: em.recentN + em.baselineN,
      confidence: watch ? "preliminary" : confidenceFor(emQ[i], Math.min(em.recentN, em.baselineN)),
      window: { from: em.baselineWindow.from, to: em.recentWindow.to },
      context: { theme: r.key, themeLabel: r.label, recentFrom: em.recentWindow.from, product: pid ?? "", productName: pid ? productName(pid) : "", watch: watch ? "yes" : "no" },
      priority: (watch ? 35 : 45) + r.diff * 100,
    });
  });

  /* 4. Safety signal: any high-severity (possible irritation) feedback */
  const high = facts.feedback.filter((x) => x.severity === "high");
  if (high.length) {
    const byProduct = new Map<string, number>();
    for (const x of high) byProduct.set(x.product_id, (byProduct.get(x.product_id) ?? 0) + 1);
    const list = [...byProduct.entries()].sort((a, b) => b[1] - a[1]).map(([p, n]) => `${productName(p)} (${n})`).join(", ");
    out.push({
      key: "safety:scalp_irritation",
      type: "safety_signal",
      title: "Possible scalp-irritation reports need human review",
      observation: `${high.length} feedback responses mention itching, redness or irritation: ${list}.`,
      evidence: { reports: high.length, total_feedback: facts.feedback.length, ...Object.fromEntries([...byProduct.entries()].map(([p, n]) => [`reports_${p}`, n])) },
      sampleSize: facts.feedback.length,
      confidence: high.length < 5 ? "preliminary" : "medium",
      window,
      context: { products: list },
      priority: 100,
    });
  }

  /* 5. Repurchase-intent gaps by stock channel */
  const ib = intentBy(facts, "channel");
  for (const r of ib) {
    const others = facts.feedback.filter((x) => x.repurchase_intent && x.channel !== r.key);
    const othersPos = others.filter((x) => x.repurchase_intent === "definitely" || x.repurchase_intent === "probably").length;
    if (r.n < 15 || others.length < MIN_N) continue;
    const t = twoProportion(Math.round(r.positive * r.n), r.n, othersPos, others.length);
    if (!(t.p < 0.05) || Math.abs(t.diff) < 0.08) continue;
    out.push({
      key: `intent:channel:${r.key}`,
      type: "intent_gap",
      title: `${r.label}: ${t.diff < 0 ? "weaker" : "stronger"} stated repurchase intent`,
      observation: `${pc(t.p1)} of ${r.label} respondents say they would definitely or probably buy again (n=${r.n}), versus ${pc(t.p2)} for other channels (n=${others.length}; p=${fmt(t.p, 3)}). This is stated intent, not observed repeat purchase.`,
      evidence: { channel_positive_rate: round(t.p1), channel_n: r.n, others_positive_rate: round(t.p2), others_n: others.length, p_value: round(t.p, 3) },
      sampleSize: r.n + others.length,
      confidence: r.n < MIN_N ? "preliminary" : confidenceFor(t.p, Math.min(r.n, others.length)),
      window,
      context: { channel: r.key, channelLabel: r.label, direction: t.diff < 0 ? "lower" : "higher" },
      priority: Math.abs(t.diff) * 60,
    });
  }

  /* 6. Running in-product experiments */
  for (const e of opts.experiments ?? []) {
    if (e.status !== "running" || (e.surface !== undefined && e.surface !== "routine_conditioner_education")) continue;
    const r = experimentReadout(facts, e.id);
    if (!r.control.exposed && !r.test.exposed) continue;
    const c = r.conditionerCoRegistration;
    const iv = r.infoView;
    out.push({
      key: `experiment:${e.id}`,
      type: "experiment_readout",
      title: `Experiment readout: ${e.name}`,
      observation: c
        ? `Conditioner information was opened by ${iv ? pc(iv.test) : "—"} of the test arm vs ${iv ? pc(iv.control) : "—"} of control. Later conditioner QR scan within ${r.windowDays} days (an engagement proxy, not a purchase): ${pc(c.test)} in test (${r.test.converted} of ${r.test.matured} matured exposures) versus ${pc(c.control)} in control (${r.control.converted} of ${r.control.matured}); difference ${fmt(c.diff * 100, 1)} points, 95% CI ${fmt(c.ciLow * 100, 1)} to ${fmt(c.ciHigh * 100, 1)}, p=${fmt(c.p, 3)}.`
        : `${r.test.exposed + r.control.exposed} customers exposed so far; none has yet completed the ${r.windowDays}-day measurement window.`,
      evidence: {
        test_exposed: r.test.exposed, control_exposed: r.control.exposed, test_matured: r.test.matured, control_matured: r.control.matured,
        test_converted: r.test.converted, control_converted: r.control.converted,
        ...(c ? { test_rate: round(c.test, 3), control_rate: round(c.control, 3), diff_points: round(c.diff * 100, 1), ci_low_points: round(c.ciLow * 100, 1), ci_high_points: round(c.ciHigh * 100, 1), p_value: round(c.p, 3) } : {}),
        ...(iv ? { test_info_view_rate: round(iv.test), control_info_view_rate: round(iv.control) } : {}),
      },
      sampleSize: r.test.matured + r.control.matured,
      confidence: r.confidence,
      window,
      context: { experimentId: e.id, experimentName: e.name, significant: c && c.p < 0.05 ? "yes" : "no", infoSignificant: iv && iv.p < 0.05 && iv.diff > 0 ? "yes" : "no" },
      level: "engagement",
      priority: 60,
    });
  }

  /* 7. Conditioner attachment proxy */
  const cp = conditionerProxy(facts);
  if (cp.shampooCustomers >= 15) {
    out.push({
      key: "attach:conditioner_proxy",
      type: "attach_proxy",
      title: "Conditioner co-registration among shampoo customers",
      observation: `${pc(cp.coRegistrationRate)} of customers who scanned a GOAT shampoo also scanned the Bond Repair Conditioner (${cp.alsoConditioner} of ${cp.shampooCustomers}); ${cp.conditionerScansPer100ShampooScans} conditioner scans per 100 shampoo scans. QR scans are a proxy, not units sold.`,
      evidence: { co_registration_rate: round(cp.coRegistrationRate, 3), shampoo_customers: cp.shampooCustomers, also_conditioner: cp.alsoConditioner, conditioner_scans_per_100_shampoo_scans: cp.conditionerScansPer100ShampooScans },
      sampleSize: cp.shampooCustomers,
      confidence: cp.shampooCustomers < MIN_N ? "preliminary" : "medium",
      window,
      context: {},
      priority: 30,
    });
  }

  /* 8. Reminder holdout status (incrementality): assignment, balance, power. Never an outcome before the read window. */
  const m = opts.measurement;
  if (m && m.reminders.length) {
    const h = holdoutReadout(m, facts.asOf);
    const assigned = h.arms.reminder.assigned + h.arms.holdout.assigned;
    out.push({
      key: "holdout:reorder-reminders",
      type: "holdout_status",
      title: "Reminder holdout: assignment on track, outcome not yet measurable",
      observation: `${assigned} opted-in customers have been randomised: ${h.arms.reminder.assigned} to reminders and ${h.arms.holdout.assigned} to the no-reminder holdout (${pc(h.balance.reminderShare)} in the reminder arm; planned ${pc(h.balance.expectedShare)}; balance-check p=${fmt(h.balance.p, 3)}). ${h.arms.reminder.delivered} reminders were delivered and ${h.arms.reminder.clicked} were clicked. Detecting a lift from ${pc(m.settings.baseline_repeat_rate)} to ${pc(m.settings.target_repeat_rate)} repeat needs ${h.power.neededPerArm} customers per arm; ${h.power.maturedPerArm} per arm have completed a ${h.windowDays}-day window. ${h.outcome ? "" : h.outcomeReason}`.trim(),
      evidence: { assigned, reminder_arm: h.arms.reminder.assigned, holdout_arm: h.arms.holdout.assigned, reminder_share: round(h.balance.reminderShare, 3),
        expected_share: h.balance.expectedShare, balance_p: round(h.balance.p, 3), delivered: h.arms.reminder.delivered, clicked: h.arms.reminder.clicked,
        needed_per_arm: h.power.neededPerArm, matured_per_arm: h.power.maturedPerArm, window_days: h.windowDays,
        baseline_rate: m.settings.baseline_repeat_rate, target_rate: m.settings.target_repeat_rate, holdout_reminders_scheduled: h.arms.holdout.scheduled },
      sampleSize: assigned,
      confidence: "preliminary",
      window: { from: (m.programme?.started_on ?? window?.from ?? ""), to: facts.asOf.toISOString().slice(0, 10) },
      context: { behaviour: m.orderReports.length ? "available" : "unavailable" },
      priority: 58,
      level: "incrementality",
    });
  }

  // De-duplicate overlapping satisfaction findings: keep the strongest per product+value.
  const seen = new Set<string>();
  return out
    .map((f) => ({ ...f, level: f.level ?? levelOf(f.type) }))
    .sort((a, b) => b.priority - a.priority)
    .filter((f) => {
      if (f.type !== "satisfaction_gap") return true;
      const k = `${f.context.product}:${f.context.value}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

export { dimLabel };
