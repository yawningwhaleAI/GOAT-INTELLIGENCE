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

export type FindingType =
  | "satisfaction_gap" | "negative_theme" | "emerging_theme" | "safety_signal" | "intent_gap" | "experiment_readout" | "attach_proxy";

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
};

const fmt = (x: number, dp = 2) => round(x, dp).toFixed(dp);
const pc = (x: number) => `${Math.round(x * 100)}%`;

export function computeFindings(facts: Facts, opts: { experiments?: { id: string; name: string; status: string }[] } = {}): Finding[] {
  const out: Finding[] = [];
  const window = dataWindow(facts);

  /* 1. Satisfaction gaps within each product (BH-corrected across every segment tested) */
  const dims: SatDim[] = ["primary_concern", "hair_type", "hair_treatment", "ease_of_use", "usage_duration", "channel"];
  const productIds = [...new Set(facts.feedback.map((x) => x.product_id))];
  const tested: { pid: string; dim: SatDim; r: ReturnType<typeof satisfactionBy>[number] }[] = [];
  for (const pid of productIds) {
    const pf = applyFilters(facts, { product: pid });
    if (pf.feedback.filter((x) => x.satisfaction_score != null).length < MIN_N) continue;
    for (const dim of dims) for (const r of satisfactionBy(pf, dim)) if (r.n >= 15 && r.restN >= 15 && Number.isFinite(r.p)) tested.push({ pid, dim, r });
  }
  const satQ = benjaminiHochberg(tested.map((x) => x.r.p));
  tested.forEach(({ pid, dim, r }, i) => {
    const q = satQ[i];
    if (!(q < FDR_Q) || Math.abs(r.diffVsRest) < 0.25) return;
    const dir = r.diffVsRest < 0 ? "lower" : "higher";
    const restMean = r.mean - r.diffVsRest;
    const segment = dim === "primary_concern" ? `customers whose main concern is ${r.label.toLowerCase()}`
      : dim === "ease_of_use" ? `customers who found it "${r.label.toLowerCase()}" to use`
      : dim === "usage_duration" ? `customers who had used it for ${r.label.toLowerCase()}`
      : dim === "channel" ? `customers whose pack came from ${r.label} stock`
      : `customers with ${r.label.toLowerCase()} hair`;
    const short = dim === "primary_concern" ? `main concern "${r.label}"`
      : dim === "ease_of_use" ? `ease of use "${r.label}"`
      : dim === "usage_duration" ? `used for ${r.label.toLowerCase()}`
      : dim === "channel" ? `${r.label} stock`
      : `${r.label.toLowerCase()} hair`;
    out.push({
      key: `sat:${pid}:${dim}:${r.key}`,
      type: "satisfaction_gap",
      title: `${productName(pid)}: ${dir} satisfaction, ${short}`,
      observation: `Among ${productName(pid)} feedback, ${segment} gave an average satisfaction of ${fmt(r.mean)} out of 5 (n=${r.n}), ${fmt(Math.abs(r.diffVsRest))} points ${dir} than other ${productName(pid)} respondents (${fmt(restMean)}, n=${r.restN}; Welch p=${fmt(r.p, 3)}, false-discovery-adjusted q=${fmt(q, 3)} across ${tested.length} segment tests).`,
      evidence: { segment_mean: round(r.mean), segment_n: r.n, rest_mean: round(restMean), rest_n: r.restN, difference: round(r.diffVsRest), p_value: round(r.p, 3), q_value: round(q, 3), tests_run: tested.length, top_box_share: round(r.topBox) },
      sampleSize: r.n + r.restN,
      confidence: r.n < MIN_N ? "preliminary" : confidenceFor(q, Math.min(r.n, r.restN)),
      window,
      context: { product: pid, productName: productName(pid), dimension: dim, dimensionLabel: SAT_DIM_LABEL[dim], value: r.key, valueLabel: r.label, direction: dir },
      priority: Math.abs(r.diffVsRest) * Math.sqrt(r.n) * (dim === "primary_concern" || dim === "ease_of_use" ? 1.3 : 1),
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
    if (e.status !== "running") continue;
    const r = experimentReadout(facts, e.id);
    if (!r.control.exposed && !r.test.exposed) continue;
    const c = r.conditionerCoRegistration;
    const iv = r.infoView;
    out.push({
      key: `experiment:${e.id}`,
      type: "experiment_readout",
      title: `Experiment readout: ${e.name}`,
      observation: c
        ? `Test arm: ${pc(c.test)} later scanned a conditioner within ${r.windowDays} days (${r.test.converted} of ${r.test.matured} matured exposures) versus ${pc(c.control)} in control (${r.control.converted} of ${r.control.matured}); difference ${fmt(c.diff * 100, 1)} points, 95% CI ${fmt(c.ciLow * 100, 1)} to ${fmt(c.ciHigh * 100, 1)}, p=${fmt(c.p, 3)}.${iv ? ` Conditioner info was opened by ${pc(iv.test)} of test vs ${pc(iv.control)} of control.` : ""}`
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
      context: { experimentId: e.id, experimentName: e.name, significant: c && c.p < 0.05 ? "yes" : "no" },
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

  // De-duplicate overlapping satisfaction findings: keep the strongest per product+value.
  const seen = new Set<string>();
  return out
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
