/**
 * The ONLY way the Growth Copilot (Claude or rules) touches data: a fixed set of aggregate
 * functions with validated inputs. No SQL from the model, no access to contact details,
 * verbatim excerpts only for roles allowed to see them, with PII patterns redacted.
 */
import { z } from "zod";
import type Anthropic from "@anthropic-ai/sdk";
import type { Facts } from "@/lib/analytics/data";
import { applyFilters, type Filters } from "@/lib/analytics/filters";
import {
  DIST_DIMS, SAT_DIMS, concernByProduct, conditionerProxy, dataSourceMix, dataWindow, distribution, emergingThemes, engagementBySegment,
  experimentReadout, intentBy, overview, productName, satisfactionBy, themeSummary,
} from "@/lib/analytics/metrics";
import { computeFindings } from "./findings";
import { NON_CAUSAL_COMPARISON_NOTE, PHASE_LABEL, holdoutReadout, measurementLadder, type MeasurementData } from "@/lib/analytics/measurement";
import { narrativeFor } from "./narrative-rules";
import { round } from "@/lib/analytics/stats";

const FiltersSchema = z.object({
  product: z.string().optional(),
  concern: z.string().optional(),
  region: z.string().optional(),
  channel: z.string().optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
}).strict();
type F = z.infer<typeof FiltersSchema>;
const toFilters = (f: F | undefined): Filters => ({ product: f?.product, concern: f?.concern, region: f?.region, channel: f?.channel, from: f?.from, to: f?.to });

const FILTERS_JSON = {
  type: "object",
  description: "Optional filters. Omit to use all data. Codes: product = bond-repair-shampoo | bond-repair-conditioner | rosemary-hairfall-shampoo | anti-dandruff-shampoo | bond-repair-mask; concern = hair_damage | dry_frizzy | hair_fall | dandruff | lack_of_shine | weak_brittle | other; region = postal region code (north | up_uttarakhand | rajasthan_gujarat | west_central | south_ka_ap_ts | south_tn_kl | east_northeast | bihar_jharkhand); channel = goat_website | zepkit | blipto | instakit; dates YYYY-MM-DD.",
  properties: {
    product: { type: "string" }, concern: { type: "string" }, region: { type: "string" }, channel: { type: "string" },
    from: { type: "string" }, to: { type: "string" },
  },
  additionalProperties: false,
} as const;

export type ToolContext = {
  facts: Facts;
  measurement: MeasurementData;
  canViewVerbatims: boolean;
  experiments: { id: string; name: string; status: string; surface: string | null; measurement_level?: string | null; primary_kpi?: string; readable_from?: string | null }[];
};
type ToolDef = { description: string; input: z.ZodType; schema: Record<string, unknown>; run: (args: never, ctx: ToolContext) => unknown };

const r2 = (x: number) => round(x, 3);
const meta = (f: Facts, sample: number, filters: Filters) => ({
  data_window: dataWindow(f), sample_size: sample, filters, data_sources: dataSourceMix(f), as_of: f.asOf.toISOString().slice(0, 10),
});
const redact = (s: string | null) => s && s.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]").replace(/\+?\d[\d\s-]{8,}\d/g, "[phone]");

export const TOOLS: Record<string, ToolDef> = {
  get_overview: {
    description: "Headline KPIs: QR scans, participating customers, profile completion, feedback rate (customers whose first scan is 21+ days old), average satisfaction with 95% CI, top concern, top product, opt-in rates.",
    input: z.object({ filters: FiltersSchema.optional() }).strict(),
    schema: { type: "object", properties: { filters: FILTERS_JSON }, additionalProperties: false },
    run: ({ filters }: { filters?: F }, ctx) => {
      const fl = toFilters(filters); const f = applyFilters(ctx.facts, fl); const o = overview(f);
      return { ...o, meta: meta(f, o.customers, fl) };
    },
  },
  get_distribution: {
    description: "Distribution of customers by a profile attribute, or of scans by product/channel. Shares are of customers who answered (or of scans).",
    input: z.object({ dimension: z.enum(DIST_DIMS), filters: FiltersSchema.optional() }).strict(),
    schema: { type: "object", properties: { dimension: { type: "string", enum: [...DIST_DIMS] }, filters: FILTERS_JSON }, required: ["dimension"], additionalProperties: false },
    run: ({ dimension, filters }: { dimension: Parameters<typeof distribution>[1]; filters?: F }, ctx) => {
      const fl = toFilters(filters); const f = applyFilters(ctx.facts, fl); const rows = distribution(f, dimension);
      return { dimension, rows: rows.map((r) => ({ key: r.key, label: r.label, n: r.n, share: r2(r.share) })), meta: meta(f, rows[0]?.den ?? 0, fl) };
    },
  },
  get_concern_by_product: {
    description: "Cross-tab of customers' primary concern by product scanned (counts and row shares).",
    input: z.object({ filters: FiltersSchema.optional() }).strict(),
    schema: { type: "object", properties: { filters: FILTERS_JSON }, additionalProperties: false },
    run: ({ filters }: { filters?: F }, ctx) => {
      const fl = toFilters(filters); const f = applyFilters(ctx.facts, fl); const x = concernByProduct(f);
      return { rows: x.rows.map((r) => ({ product: r.label, total: r.total, cells: r.cells.filter((c) => c.n).map((c) => ({ concern: c.concern, n: c.n, share: r2(c.share) })) })), meta: meta(f, x.rows.reduce((a, r) => a + r.total, 0), fl) };
    },
  },
  get_satisfaction: {
    description: "Average satisfaction (1–5) by a dimension, with n, 95% CI, share scoring 4–5, difference vs everyone else and Welch p-value. status=insufficient when n<30. Differences are associations, not causes.",
    input: z.object({ dimension: z.enum(SAT_DIMS), filters: FiltersSchema.optional() }).strict(),
    schema: { type: "object", properties: { dimension: { type: "string", enum: [...SAT_DIMS] }, filters: FILTERS_JSON }, required: ["dimension"], additionalProperties: false },
    run: ({ dimension, filters }: { dimension: (typeof SAT_DIMS)[number]; filters?: F }, ctx) => {
      const fl = toFilters(filters); const f = applyFilters(ctx.facts, fl); const rows = satisfactionBy(f, dimension);
      return {
        dimension,
        rows: rows.map((r) => ({ key: r.key, label: r.label, n: r.n, mean: r2(r.mean), ci95: [r2(r.ciLow), r2(r.ciHigh)], top_box: r2(r.topBox), diff_vs_rest: r2(r.diffVsRest), p_value: r2(r.p), status: r.status })),
        meta: meta(f, f.feedback.filter((x) => x.satisfaction_score != null).length, fl),
      };
    },
  },
  get_feedback_themes: {
    description: "Themes in written feedback: mentions, how many raise it as a problem (negative), share of text feedback, top product. Also sentiment split and count of high-severity (possible irritation) reports.",
    input: z.object({ filters: FiltersSchema.optional() }).strict(),
    schema: { type: "object", properties: { filters: FILTERS_JSON }, additionalProperties: false },
    run: ({ filters }: { filters?: F }, ctx) => {
      const fl = toFilters(filters); const f = applyFilters(ctx.facts, fl); const t = themeSummary(f);
      return { responses_with_text: t.withText, total_feedback: t.total, sentiment: t.sentiment, high_severity: t.highSeverity,
        themes: t.themes.map((x) => ({ key: x.key, label: x.label, mentions: x.mentions, negative: x.negative, share: r2(x.share), top_product: x.topProduct && productName(x.topProduct) })),
        meta: meta(f, t.withText, fl) };
    },
  },
  get_emerging_themes: {
    description: "Complaint themes compared between the last 30 days and the previous 60 days (two-proportion test). Small samples: treat as signals.",
    input: z.object({ filters: FiltersSchema.optional() }).strict(),
    schema: { type: "object", properties: { filters: FILTERS_JSON }, additionalProperties: false },
    run: ({ filters }: { filters?: F }, ctx) => {
      const fl = toFilters(filters); const f = applyFilters(ctx.facts, fl); const e = emergingThemes(f);
      return { recent_n: e.recentN, baseline_n: e.baselineN, recent_window: e.recentWindow, baseline_window: e.baselineWindow,
        rows: e.rows.slice(0, 8).map((r) => ({ key: r.key, label: r.label, recent: r.recent, baseline: r.baseline, recent_rate: r2(r.recentRate), baseline_rate: r2(r.baselineRate), p_value: r2(r.p) })),
        meta: meta(f, e.recentN + e.baselineN, fl) };
    },
  },
  get_feedback_excerpts: {
    description: "Up to 5 short anonymised feedback excerpts matching a theme/product/sentiment. Only available to analyst and admin roles. Use sparingly, to illustrate a theme.",
    input: z.object({ theme: z.string().optional(), sentiment: z.enum(["positive", "negative", "mixed", "neutral"]).optional(), limit: z.number().int().min(1).max(5).optional(), filters: FiltersSchema.optional() }).strict(),
    schema: { type: "object", properties: { theme: { type: "string" }, sentiment: { type: "string", enum: ["positive", "negative", "mixed", "neutral"] }, limit: { type: "integer" }, filters: FILTERS_JSON }, additionalProperties: false },
    run: ({ theme, sentiment, limit, filters }: { theme?: string; sentiment?: string; limit?: number; filters?: F }, ctx) => {
      if (!ctx.canViewVerbatims) return { error: "Your role can see aggregates only. Verbatim excerpts are restricted to analyst and admin roles." };
      const fl = toFilters(filters); const f = applyFilters(ctx.facts, fl);
      const xs = f.feedback.filter((x) => (x.positive_feedback || x.improvement_feedback) && (!theme || x.themes.includes(theme)) && (!sentiment || x.sentiment === sentiment));
      return {
        matching: xs.length,
        excerpts: xs.slice(-Math.min(limit ?? 3, 5)).map((x) => ({ product: productName(x.product_id), satisfaction: x.satisfaction_score, liked: redact(x.positive_feedback), improve: redact(x.improvement_feedback), date: x.submitted_at.toISOString().slice(0, 10) })),
        meta: meta(f, xs.length, fl),
      };
    },
  },
  get_conditioner_attachment: {
    description: "QR-based conditioner attachment PROXY: share of shampoo scanners who also scanned the conditioner, conditioner scans per 100 shampoo scans, by channel. Not units sold.",
    input: z.object({ filters: FiltersSchema.optional() }).strict(),
    schema: { type: "object", properties: { filters: FILTERS_JSON }, additionalProperties: false },
    run: ({ filters }: { filters?: F }, ctx) => {
      const fl = toFilters(filters); const f = applyFilters(ctx.facts, fl); const c = conditionerProxy(f);
      return { shampoo_customers: c.shampooCustomers, also_conditioner: c.alsoConditioner, co_registration_rate: r2(c.coRegistrationRate), ci95: [r2(c.ci.low), r2(c.ci.high)],
        conditioner_scans_per_100_shampoo_scans: c.conditionerScansPer100ShampooScans,
        by_channel: c.byChannel.map((x) => ({ ...x, rate: r2(x.rate) })), caveat: "QR scans are a proxy for purchase. Units per 100 requires order data.",
        meta: meta(f, c.shampooCustomers, fl) };
    },
  },
  get_engagement: {
    description: "Share of customers who engaged beyond the routine (expanded a step, read education or conditioner info, or gave feedback), by segment.",
    input: z.object({ dimension: z.enum(["primary_concern", "postal_region", "channel"]), filters: FiltersSchema.optional() }).strict(),
    schema: { type: "object", properties: { dimension: { type: "string", enum: ["primary_concern", "postal_region", "channel"] }, filters: FILTERS_JSON }, required: ["dimension"], additionalProperties: false },
    run: ({ dimension, filters }: { dimension: "primary_concern" | "postal_region" | "channel"; filters?: F }, ctx) => {
      const fl = toFilters(filters); const f = applyFilters(ctx.facts, fl); const rows = engagementBySegment(f, dimension);
      return { dimension, rows: rows.map((r) => ({ key: r.key, label: r.label, n: r.n, rate: r2(r.rate), ci95: [r2(r.ci.low), r2(r.ci.high)], preliminary: r.preliminary })), meta: meta(f, f.customers.length, fl) };
    },
  },
  get_repurchase_intent: {
    description: "Stated repurchase intent (definitely/probably) from the feedback survey, by product or channel. This is what respondents SAY, NOT observed repeat purchase. Verified repeat purchase is only in get_measurement.",
    input: z.object({ dimension: z.enum(["product", "channel"]), filters: FiltersSchema.optional() }).strict(),
    schema: { type: "object", properties: { dimension: { type: "string", enum: ["product", "channel"] }, filters: FILTERS_JSON }, required: ["dimension"], additionalProperties: false },
    run: ({ dimension, filters }: { dimension: "product" | "channel"; filters?: F }, ctx) => {
      const fl = toFilters(filters); const f = applyFilters(ctx.facts, fl); const rows = intentBy(f, dimension);
      return { dimension, rows: rows.map((r) => ({ key: r.key, label: r.label, n: r.n, positive_intent: r2(r.positive), ci95: [r2(r.ci.low), r2(r.ci.high)], preliminary: r.preliminary })), meta: meta(f, rows.reduce((a, r) => a + r.n, 0), fl) };
    },
  },
  get_experiments: {
    description: "All experiments with status, measurement level, primary KPI and readable-from date; for the in-product conditioner messaging experiment, the live readout (exposures, info-view rate, later conditioner QR scan within 42 days as an engagement proxy, CI and p-value).",
    input: z.object({}).strict(),
    schema: { type: "object", properties: {}, additionalProperties: false },
    run: (_: object, ctx) => ({
      experiments: ctx.experiments.map((e) => ({ id: e.id, name: e.name, status: e.status, measurement_level: e.measurement_level ?? null, primary_kpi: e.primary_kpi ?? null,
        readable_from: e.readable_from ?? null, live_readout: e.surface === "routine_conditioner_education" ? experimentReadout(ctx.facts, e.id) : null })),
      meta: meta(ctx.facts, ctx.facts.customers.length, {}),
    }),
  },
  get_findings: {
    description: "Statistically tested findings (segment satisfaction gaps with false-discovery correction, recurring and emerging complaint themes, safety signals, intent gaps, experiment readouts), each with evidence, sample size, confidence and a suggested experiment.",
    input: z.object({}).strict(),
    schema: { type: "object", properties: {}, additionalProperties: false },
    run: (_: object, ctx) => {
      const fs = computeFindings(ctx.facts, { experiments: ctx.experiments, measurement: ctx.measurement }).slice(0, 10);
      return { findings: fs.map((x) => {
        const n = narrativeFor(x);
        return { key: x.key, type: x.type, level: x.level, title: x.title, observed_fact: x.observation, pattern: n.pattern, hypothesis: n.hypothesis,
          recommended_experiment: n.recommended_experiment, next_action: n.next_action, confidence: x.confidence, sample_size: x.sampleSize, period: x.window };
      }), meta: meta(ctx.facts, ctx.facts.feedback.length, {}) };
    },
  },
  get_measurement: {
    description: "The measurement ladder (exposure: QR-tagged units shipped; engagement: scans, profiles, opt-ins; intent: reminder clicks, routine engagement; behaviour: VERIFIED repeat orders only; incrementality: randomised reminder holdout), the programme clock (Day N, which levels are reportable yet) and the holdout readout (assignment, balance check, power needed per arm, outcome or why it is unavailable). Use this for ANY question about repeat purchase, reminders, QR impact or ROI.",
    input: z.object({}).strict(),
    schema: { type: "object", properties: {}, additionalProperties: false },
    run: (_: object, ctx) => {
      const lad = measurementLadder(ctx.facts, ctx.measurement);
      const h = holdoutReadout(ctx.measurement, ctx.facts.asOf);
      return {
        programme: { ...lad.clock, phase_label: PHASE_LABEL[lad.clock.phase] },
        levels: lad.levels.map((l) => ({ level: l.level, status: l.status, note: l.statusNote, metrics: l.metrics.map((x) => ({ label: x.label, value: x.value == null ? null : r2(x.value), num: x.num, den: x.den, kind: x.kind, note: x.note })) })),
        holdout: {
          reminder_arm: h.arms.reminder, holdout_arm: h.arms.holdout,
          balance: { reminder_share: r2(h.balance.reminderShare), expected_share: h.balance.expectedShare, p_value: r2(h.balance.p) },
          power: { needed_per_arm: h.power.neededPerArm, matured_per_arm: h.power.maturedPerArm, outcome_window_days: h.windowDays,
            baseline_rate: ctx.measurement.settings.baseline_repeat_rate, target_rate: ctx.measurement.settings.target_repeat_rate },
          outcome: h.outcome, outcome_unavailable_reason: h.outcome ? null : h.outcomeReason,
        },
        scanner_vs_non_scanner: NON_CAUSAL_COMPARISON_NOTE,
        meta: meta(ctx.facts, ctx.measurement.reminders.length, {}),
      };
    },
  },
};

export function runTool(name: string, rawArgs: unknown, ctx: ToolContext): { ok: true; result: unknown } | { ok: false; error: string } {
  const def = TOOLS[name];
  if (!def) return { ok: false, error: `Unknown tool ${name}` };
  const parsed = def.input.safeParse(rawArgs ?? {});
  if (!parsed.success) return { ok: false, error: `Invalid arguments: ${parsed.error.issues.map((i) => i.message).join("; ")}` };
  try {
    return { ok: true, result: def.run(parsed.data as never, ctx) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export const anthropicTools = (): Anthropic.Beta.BetaTool[] =>
  Object.entries(TOOLS).map(([name, d]) => ({ name, description: d.description, input_schema: d.schema as Anthropic.Beta.BetaTool.InputSchema }));
