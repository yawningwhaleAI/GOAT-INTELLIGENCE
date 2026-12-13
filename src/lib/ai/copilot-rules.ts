/**
 * Demo-mode Growth Copilot ("rules-v1"): routes a question to the same controlled tools Claude uses,
 * then writes the answer from their results with fixed templates. It cannot invent numbers.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- templates read the JSON returned by our own tools (copilot-tools.ts);
   every number they print comes from that output, and a missing field fails loudly in tests/demo. */
import { runTool, type ToolContext } from "./copilot-tools";
import type { CopilotAnswer } from "./claude";
import { CATALOG } from "@/content/catalog";

type Args = Record<string, unknown>;
const pct = (x: number) => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : "n/a");
const f2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : "n/a");

function detectFilters(q: string): Args {
  const f: Args = {};
  const s = q.toLowerCase();
  if (/conditioner/.test(s) && !/attach|add|pair|routine/.test(s)) f.product = "bond-repair-conditioner";
  if (/\bmask\b/.test(s)) f.product = "bond-repair-mask";
  if (/rosemary|hairfall shampoo|hair fall shampoo/.test(s)) f.product = "rosemary-hairfall-shampoo";
  if (/anti[- ]?dandruff/.test(s)) f.product = "anti-dandruff-shampoo";
  if (/bond repair shampoo|bond shampoo/.test(s)) f.product = "bond-repair-shampoo";
  for (const ch of ["zepkit", "blipto", "instakit"]) if (s.includes(ch)) f.channel = ch;
  if (/website|d2c/.test(s)) f.channel = "goat_website";
  if (/frizz/.test(s)) f.concern = "dry_frizzy";
  return f;
}

type Route = { test: RegExp; build: (q: string, filters: Args) => [string, Args][]; write: (results: Record<string, any>, filters: Args, question: string) => string };

const scope = (filters: Args) => (Object.keys(filters).length ? ` (filtered: ${Object.entries(filters).map(([k, v]) => `${k}=${v}`).join(", ")})` : "");
const windowLine = (m: any) => `Data: ${m.data_window ? `${m.data_window.from} to ${m.data_window.to}` : "no data"}, n=${m.sample_size}${m.data_sources?.synthetic ? ". Simulated demo data." : "."}`;

const SCANNER_COMPARISON = /scanners? (vs|versus|compared)|non[- ]?scanners?|didn'?t scan|qr (impact|roi|effect|uplift)|impact of (the )?qr/i;

const ROUTES: Route[] = [
  {
    test: /scanners? (vs|versus|compared)|non[- ]?scanners?|didn'?t scan|qr (impact|roi|effect|uplift)|impact of (the )?qr|reminders?|holdout|repeat|repurchase|buy again|loyal|incremental/i,
    build: (q, f) => [["get_measurement", {}], ["get_repurchase_intent", { dimension: /channel|platform/i.test(q) ? "channel" : "product", filters: f }]],
    write: (r, _f, q) => {
      const m = r.get_measurement;
      const h = m.holdout;
      const intent = r.get_repurchase_intent;
      const behaviour = (m.levels as any[]).find((x) => x.level === "behaviour");
      return [
        SCANNER_COMPARISON.test(q) ? m.scanner_vs_non_scanner : "",
        `Programme day ${m.programme.day ?? "n/a"}: ${m.programme.phase_label}.`,
        `Verified repeat purchase: ${behaviour.note}`,
        `Reminder holdout: ${h.reminder_arm.assigned} opted-in customers in the reminder arm and ${h.holdout_arm.assigned} in the no-reminder holdout (reminder share ${pct(h.balance.reminder_share)}, planned ${pct(h.balance.expected_share)}). ${h.reminder_arm.delivered} reminders delivered and ${h.reminder_arm.clicked} clicked; clicks are intent, not orders.`,
        `Power: detecting a change from ${pct(h.power.baseline_rate)} to ${pct(h.power.target_rate)} repeat needs ${h.power.needed_per_arm} customers per arm; ${h.power.matured_per_arm} per arm have completed the ${h.power.outcome_window_days}-day window so far.`,
        h.outcome ? `Outcome: reminder arm ${pct(h.outcome.reminderRate)} vs holdout ${pct(h.outcome.holdoutRate)} (p=${f2(h.outcome.p)}).` : `Outcome: ${h.outcome_unavailable_reason}`,
        intent.rows.length ? `Stated repurchase intent (survey answers, not purchases): ${(intent.rows as any[]).slice(0, 4).map((y) => `${y.label} ${pct(y.positive_intent)} (n=${y.n})`).join("; ")}.` : "",
        windowLine(m.meta),
      ].filter(Boolean).join("\n");
    },
  },
  {
    test: /experiment|test ideas|what should we test|suggest/i,
    build: () => [["get_findings", {}], ["get_experiments", {}]],
    write: (r) => {
      const fs = (r.get_findings.findings as any[]).filter((x) => x.type !== "safety_signal" && x.type !== "experiment_readout").slice(0, 3);
      if (!fs.length) return "There is not enough evidence yet to propose data-backed experiments.";
      return [
        "Three experiments grounded in current findings:",
        ...fs.map((x, i) => `${i + 1}. ${x.title} [${x.confidence}, ${x.level}]\n   Observed: ${x.observed_fact}\n   Hypothesis: ${x.hypothesis}\n   Experiment: ${x.recommended_experiment}\n   Next action: ${x.next_action}`),
        windowLine(r.get_findings.meta),
      ].join("\n");
    },
  },
  {
    test: /attach|conditioner.*(opportunit|add|pair|step)|cross[- ]?sell/i,
    build: (_q, f) => [["get_conditioner_attachment", { filters: f }], ["get_feedback_themes", { filters: { product: "bond-repair-conditioner" } }], ["get_experiments", {}]],
    write: (r) => {
      const c = r.get_conditioner_attachment;
      const t = (r.get_feedback_themes.themes as any[]).filter((x) => x.negative > 0).slice(0, 3);
      const exp = (r.get_experiments.experiments as any[]).find((e) => e.live_readout?.conditionerCoRegistration);
      const ro = exp?.live_readout;
      return [
        `${pct(c.co_registration_rate)} of shampoo customers also scanned the conditioner (${c.also_conditioner} of ${c.shampoo_customers}; 95% CI ${pct(c.ci95[0])}–${pct(c.ci95[1])}). This is an engagement proxy, not units sold.`,
        t.length ? `- Most-raised conditioner problems: ${t.map((x) => `${x.label} (${x.negative})`).join(", ")}. Clearer routine guidance is the first lever.` : "",
        ro?.conditionerCoRegistration ? `- Running experiment "${exp.name}": information opened by ${pct(ro.infoView.test)} (test) vs ${pct(ro.infoView.control)} (control); later conditioner scan (proxy) ${pct(ro.conditionerCoRegistration.test)} vs ${pct(ro.conditionerCoRegistration.control)}, p=${f2(ro.conditionerCoRegistration.p)}${ro.conditionerCoRegistration.p >= 0.05 ? " — not distinguishable from chance" : ""}.` : "",
        "- True attachment (conditioner per 100 shampoo orders) needs platform sales reports; the Blipto Repair Duo test is read from those.",
        windowLine(c.meta),
      ].filter(Boolean).join("\n");
    },
  },
  {
    test: /complain|negative|problem|issue|unhappy|dislike/i,
    build: (_q, f) => [["get_feedback_themes", { filters: f }], ["get_emerging_themes", { filters: f }]],
    write: (r, f) => {
      const t = r.get_feedback_themes;
      const neg = (t.themes as any[]).filter((x) => x.negative > 0).sort((a, b) => b.negative - a.negative).slice(0, 5);
      const em = (r.get_emerging_themes.rows as any[]).filter((x) => x.p_value < 0.1 && x.recent > x.baseline).slice(0, 2);
      if (!neg.length) return `No complaint themes found in written feedback${scope(f)}.`;
      return [
        `Top complaints in written feedback${scope(f)} (${t.responses_with_text} responses with comments):`,
        ...neg.map((x) => `- ${x.label}: ${x.negative} responses${x.top_product ? `, most often about ${x.top_product}` : ""}`),
        t.high_severity ? `- ${t.high_severity} response(s) mention possible scalp irritation and need human review.` : "",
        em.length ? `Rising recently (signals, small samples): ${em.map((x) => `${x.label} ${pct(x.recent_rate)} vs ${pct(x.baseline_rate)}`).join("; ")}.` : "",
        windowLine(t.meta),
      ].filter(Boolean).join("\n");
    },
  },
  {
    test: /satisf|happiest|rating|highest|best|lowest|worst/i,
    build: (q, f) => {
      const dim = /second/i.test(q) ? "secondary_concern" : /concern/i.test(q) ? "primary_concern" : /region|pin|city|state/i.test(q) ? "postal_region" : /channel|platform/i.test(q) ? "channel" : /ease|usage/i.test(q) ? "ease_of_use" : "product";
      return [["get_satisfaction", { dimension: dim, filters: f }]];
    },
    write: (r, f) => {
      const s = r.get_satisfaction;
      const rows = (s.rows as any[]).slice().sort((a, b) => b.mean - a.mean);
      if (!rows.length) return "No satisfaction scores in this selection yet.";
      const best = rows[0], worst = rows[rows.length - 1];
      const overlap = rows.length > 1 && best.ci95[0] <= rows[1].ci95[1];
      return [
        `By ${s.dimension.replace(/_/g, " ")}${scope(f)}, the highest average satisfaction is ${best.label} at ${f2(best.mean)} / 5 (n=${best.n}); the lowest is ${worst.label} at ${f2(worst.mean)} (n=${worst.n}).`,
        ...rows.map((x) => `- ${x.label}: ${f2(x.mean)} (95% CI ${f2(x.ci95[0])}–${f2(x.ci95[1])}, n=${x.n})${x.n < 30 ? " — preliminary" : ""}`),
        overlap ? "The top two overlap within their confidence intervals, so the ranking between them is not reliable." : "",
        "These are associations in self-reported feedback, not causes.",
        windowLine(s.meta),
      ].filter(Boolean).join("\n");
    },
  },
  {
    test: /segment|investigate|who should|which customers/i,
    build: () => [["get_findings", {}]],
    write: (r) => {
      const fs = (r.get_findings.findings as any[]).filter((x) => ["satisfaction_gap", "intent_gap", "negative_theme"].includes(x.type)).slice(0, 4);
      if (!fs.length) return "No segment stands out after correcting for the number of comparisons. Collect more feedback before targeting a segment.";
      return ["Segments worth investigating next (associations to investigate, not causes):", ...fs.map((x) => `- ${x.title} [${x.confidence}]: ${x.observed_fact}`), windowLine(r.get_findings.meta)].join("\n");
    },
  },
  {
    test: /concern|why .*buy|need/i,
    build: (_q, f) => [["get_distribution", { dimension: "primary_concern", filters: f }]],
    write: (r, f) => {
      const d = r.get_distribution;
      const rows = d.rows as any[];
      if (!rows.length) return "No hair-concern answers in this selection.";
      return [
        `The most common primary concern${scope(f)} is ${rows[0].label} (${pct(rows[0].share)} of ${d.meta.sample_size} customers who answered), followed by ${rows.slice(1, 3).map((x) => `${x.label} (${pct(x.share)})`).join(" and ")}.`,
        ...rows.map((x) => `- ${x.label}: ${x.n} (${pct(x.share)})`),
        windowLine(d.meta),
      ].join("\n");
    },
  },
  {
    test: /engag|opt[- ]?in|funnel|complet/i,
    build: (_q, f) => [["get_overview", { filters: f }], ["get_engagement", { dimension: "channel", filters: f }]],
    write: (r) => {
      const o = r.get_overview;
      const e = r.get_engagement.rows as any[];
      return [
        `${o.customers} customers started the QR journey${o.scans !== o.customers ? ` (${o.scans} scans)` : ""}. ${pct(o.profileRate.value)} told us their main concern; ${pct(o.followUpOptIn.value)} currently opt into the feedback check-in and ${pct(o.marketingOptIn.value)} into marketing reminders; ${pct(o.feedbackRate.value)} of customers who scanned 21+ days ago gave feedback.`,
        "Engagement beyond the routine, by channel:",
        ...e.map((x) => `- ${x.label}: ${pct(x.rate)} (n=${x.n})${x.preliminary ? " — preliminary" : ""}`),
        windowLine(o.meta),
      ].join("\n");
    },
  },
  {
    test: /overview|summary|how are we|kpi|headline/i,
    build: (_q, f) => [["get_overview", { filters: f }]],
    write: (r, f) => {
      const o = r.get_overview;
      return [
        `Summary${scope(f)}: ${o.scans} QR scans from ${o.customers} customers. Average satisfaction ${f2(o.satisfaction.mean)} / 5 (n=${o.satisfaction.n}). Most common concern: ${o.topConcern?.label ?? "n/a"}. Most scanned product: ${o.topProduct?.label ?? "n/a"}.`,
        windowLine(o.meta),
      ].join("\n");
    },
  },
];

export function copilotRules(question: string, ctx: ToolContext): CopilotAnswer {
  const filters = detectFilters(question);
  const route = ROUTES.find((r) => r.test.test(question));
  if (!route) {
    return {
      answer: "In demo mode I can answer questions about: customer concerns, satisfaction (by product, concern, region, channel), complaint themes, conditioner attachment, engagement and opt-ins, reminders and repeat-purchase measurement, segments to investigate, and experiment ideas. Try one of the suggested questions. With a Claude API key configured, free-form questions are supported.",
      calls: [],
      mode: "rules-v1",
    };
  }
  const calls: CopilotAnswer["calls"] = [];
  const results: Record<string, unknown> = {};
  for (const [tool, args] of route.build(question, filters)) {
    const r = runTool(tool, args, ctx);
    calls.push({ tool, args, ok: r.ok, result: r.ok ? r.result : r.error });
    if (!r.ok) return { answer: `Could not answer: ${r.error}`, calls, mode: "rules-v1" };
    results[tool] = r.result;
  }
  return { answer: route.write(results as Record<string, any>, filters, question), calls, mode: "rules-v1" };
}

export const SUGGESTED_QUESTIONS = [
  "What are our most common customer concerns?",
  "Which product has the highest satisfaction?",
  "What are customers complaining about most?",
  "What are the biggest opportunities to improve conditioner attachment?",
  "Which customer segments should we investigate next?",
  "Suggest three experiments based on the available data.",
  "Are reminders increasing repeat purchase yet?",
  "Do customers who scan the QR buy again more than those who don't?",
];
export const PRODUCT_IDS = CATALOG.map((p) => p.id);
