/**
 * Loads analytic facts from the PII-free v_* views only. Contact details are never selected.
 * At demo scale (~1k customers) aggregation in TypeScript is instant and keeps one code path
 * for dashboard, insight engine and copilot. At larger scale, move the aggregates into SQL views.
 */
import type { Db } from "@/lib/db";
import type { Concern } from "@/lib/domain";

export type DataSource = "synthetic" | "demo_entry" | "live";

export type CustomerFact = {
  customer_id: string;
  data_source: DataSource;
  created_at: Date;
  primary_concern: Concern | null;
  secondary_concern: Concern | null;
  hair_type: string | null;
  hair_texture: string | null;
  hair_treatments: string[];
  wash_frequency: string | null;
  has_profile: boolean;
  follow_up_opt_in: boolean;
  marketing_opt_in: boolean;
  first_scan_at: Date | null;
  cohort: string | null; // YYYY-MM of first scan
};
export type ScanFact = {
  scan_id: string;
  customer_id: string;
  product_id: string;
  campaign_id: string | null;
  scanned_at: Date;
  channel: string; // stock channel from the QR campaign (or 'other')
  purchase_channel: string | null; // self-reported, optional
  data_source: DataSource;
};
export type FeedbackFact = {
  feedback_id: string;
  customer_id: string;
  product_id: string;
  scan_id: string | null;
  satisfaction_score: number | null;
  perceived_improvement: string | null;
  ease_of_use: string | null;
  usage_duration: string | null;
  liked_most: string[];
  improvement_areas: string[];
  positive_feedback: string | null;
  improvement_feedback: string | null;
  repurchase_intent: string | null;
  submitted_at: Date;
  data_source: DataSource;
  channel: string;
  main_theme: string | null;
  themes: string[];
  negative_themes: string[];
  sentiment: string | null;
  category: string | null;
  severity: string | null;
  confidence: number | null;
  classifier: string | null;
  // joined customer attributes (for slicing)
  primary_concern: Concern | null;
  hair_type: string | null;
  hair_texture: string | null;
  hair_treatments: string[];
  wash_frequency: string | null;
  cohort: string | null;
};
export type EventFact = {
  customer_id: string;
  scan_id: string | null;
  event_type: string;
  experiment_id: string | null;
  variant: "control" | "test" | null;
  occurred_at: Date;
};
export type Facts = {
  customers: CustomerFact[];
  scans: ScanFact[];
  feedback: FeedbackFact[];
  events: EventFact[];
  asOf: Date;
};

const d = (v: unknown) => (v instanceof Date ? v : new Date(String(v)));
const month = (t: Date) => t.toISOString().slice(0, 7);

export async function loadFacts(db: Db): Promise<Facts> {
  const [customers, scans, feedback, events] = await Promise.all([
    db.query<Record<string, unknown>>("select * from v_customer_facts"),
    db.query<Record<string, unknown>>("select * from v_scan_facts order by scanned_at"),
    db.query<Record<string, unknown>>("select * from v_feedback_facts order by submitted_at"),
    db.query<Record<string, unknown>>(
      "select customer_id, scan_id, event_type, experiment_id, variant, occurred_at from engagement_events",
    ),
  ]);

  const scanFacts: ScanFact[] = scans.map((s) => ({
    scan_id: String(s.scan_id),
    customer_id: String(s.customer_id),
    product_id: String(s.product_id),
    campaign_id: (s.campaign_id as string) ?? null,
    scanned_at: d(s.scanned_at),
    channel: (s.campaign_channel as string) ?? "other",
    purchase_channel: (s.purchase_channel as string) ?? null,
    data_source: s.data_source as DataSource,
  }));
  const firstScan = new Map<string, Date>();
  for (const s of scanFacts) {
    const prev = firstScan.get(s.customer_id);
    if (!prev || s.scanned_at < prev) firstScan.set(s.customer_id, s.scanned_at);
  }

  const customerFacts: CustomerFact[] = customers.map((c) => {
    const fs = firstScan.get(String(c.customer_id)) ?? null;
    return {
      customer_id: String(c.customer_id),
      data_source: c.data_source as DataSource,
      created_at: d(c.created_at),
      primary_concern: (c.primary_concern as Concern) ?? null,
      secondary_concern: (c.secondary_concern as Concern) ?? null,
      hair_type: (c.hair_type as string) ?? null,
      hair_texture: (c.hair_texture as string) ?? null,
      hair_treatments: (c.hair_treatments as string[]) ?? [],
      wash_frequency: (c.wash_frequency as string) ?? null,
      has_profile: Boolean(c.has_profile),
      follow_up_opt_in: Boolean(c.follow_up_opt_in),
      marketing_opt_in: Boolean(c.marketing_opt_in),
      first_scan_at: fs,
      cohort: fs ? month(fs) : null,
    };
  });
  const byId = new Map(customerFacts.map((c) => [c.customer_id, c]));

  const feedbackFacts: FeedbackFact[] = feedback.map((f) => {
    const c = byId.get(String(f.customer_id));
    return {
      feedback_id: String(f.feedback_id),
      customer_id: String(f.customer_id),
      product_id: String(f.product_id),
      scan_id: (f.scan_id as string) ?? null,
      satisfaction_score: f.satisfaction_score == null ? null : Number(f.satisfaction_score),
      perceived_improvement: (f.perceived_improvement as string) ?? null,
      ease_of_use: (f.ease_of_use as string) ?? null,
      usage_duration: (f.usage_duration as string) ?? null,
      liked_most: (f.liked_most as string[]) ?? [],
      improvement_areas: (f.improvement_areas as string[]) ?? [],
      positive_feedback: (f.positive_feedback as string) ?? null,
      improvement_feedback: (f.improvement_feedback as string) ?? null,
      repurchase_intent: (f.repurchase_intent as string) ?? null,
      submitted_at: d(f.submitted_at),
      data_source: f.data_source as DataSource,
      channel: (f.campaign_channel as string) ?? "other",
      main_theme: (f.main_theme as string) ?? null,
      themes: (f.themes as string[]) ?? [],
      negative_themes: (f.negative_themes as string[]) ?? [],
      sentiment: (f.sentiment as string) ?? null,
      category: (f.category as string) ?? null,
      severity: (f.severity as string) ?? null,
      confidence: f.confidence == null ? null : Number(f.confidence),
      classifier: (f.classifier as string) ?? null,
      primary_concern: c?.primary_concern ?? null,
      hair_type: c?.hair_type ?? null,
      hair_texture: c?.hair_texture ?? null,
      hair_treatments: c?.hair_treatments ?? [],
      wash_frequency: c?.wash_frequency ?? null,
      cohort: c?.cohort ?? null,
    };
  });

  const eventFacts: EventFact[] = events.map((e) => ({
    customer_id: String(e.customer_id),
    scan_id: (e.scan_id as string) ?? null,
    event_type: String(e.event_type),
    experiment_id: (e.experiment_id as string) ?? null,
    variant: (e.variant as "control" | "test") ?? null,
    occurred_at: d(e.occurred_at),
  }));

  const times = [...scanFacts.map((s) => s.scanned_at.getTime()), ...feedbackFacts.map((f) => f.submitted_at.getTime())];
  const asOf = new Date(times.length ? Math.max(...times) : Date.now());
  return { customers: customerFacts, scans: scanFacts, feedback: feedbackFacts, events: eventFacts, asOf };
}
