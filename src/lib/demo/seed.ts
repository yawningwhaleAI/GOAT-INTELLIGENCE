/**
 * Seeds reference data (always) and the synthetic demo dataset (demo mode / SEED_SYNTHETIC=true).
 * Idempotent: guarded by app_meta keys.
 */
import { bulkInsert, type Db } from "@/lib/db";
import { CATALOG } from "@/content/catalog";
import { CONSENT_TEXTS } from "@/content/privacy";
import { classifyRules } from "@/lib/ai/classify-rules";
import { generateInsights } from "@/lib/ai/insights";
import { hashPassword } from "@/lib/auth/password";
import { CAMPAIGNS, EXPERIMENT_IDS, SEED, generateDataset } from "./generate";

export async function seedReferenceData(db: Db) {
  for (const p of CATALOG) {
    await db.query(
      `insert into products (id, name, category, size_label, size_ml, mrp_inr, designed_for, description, content, content_updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'seed') on conflict (id) do nothing`,
      [p.id, p.name, p.category, p.sizeLabel, p.sizeMl, p.mrpInr, p.designedFor, p.description, JSON.stringify(p.content)],
    );
    await db.query(
      `insert into product_content_history (product_id, version, content, status, changed_by)
       values ($1, 1, $2, 'placeholder_pending_approval', 'seed') on conflict do nothing`,
      [p.id, JSON.stringify(p.content)],
    );
  }
  for (const c of CAMPAIGNS) {
    await db.query(
      `insert into qr_campaigns (id, product_id, channel, label, bundle, started_on) values ($1,$2,$3,$4,$5,$6) on conflict (id) do nothing`,
      [c.id, c.product_id, c.channel, c.label, "bundle" in c ? c.bundle : null, c.started_on],
    );
  }
  for (const t of CONSENT_TEXTS) {
    await db.query(
      `insert into consent_texts (version, consent_type, body, effective_from) values ($1,$2,$3,$4) on conflict (version) do nothing`,
      [t.version, t.consentType, t.body, t.effectiveFrom],
    );
  }
}

export async function ensureSeeded(db: Db) {
  await seedReferenceData(db);
  const done = await db.query("select 1 from app_meta where key = 'synthetic_seed'");
  if (done.length) return;

  const ds = generateDataset(SEED);
  await db.tx(async (t) => {
    await bulkInsert(t, "customers", ["id", "anonymous_id", "data_source", "created_at"], ds.customers);
    await bulkInsert(t, "customer_contacts", ["customer_id", "email", "phone", "preferred_channel", "created_at"], ds.contacts);
    await bulkInsert(t, "qr_scans", ["id", "customer_id", "product_id", "campaign_id", "scanned_at", "purchase_channel", "purchase_channel_source", "data_source"], ds.scans);
    await bulkInsert(t, "customer_profiles", ["customer_id", "primary_concern", "primary_concern_other", "secondary_concern", "hair_type", "hair_texture", "hair_treatments", "wash_frequency", "updated_at"], ds.profiles);
    await bulkInsert(t, "consent_records", ["id", "customer_id", "consent_type", "consent_status", "consent_text_version", "consent_timestamp", "withdrawal_timestamp", "data_source"], ds.consents);

    await seedExperiments(t);
    await bulkInsert(t, "routines", ["id", "customer_id", "product_id", "scan_id", "routine_content", "content_version", "experiment_id", "variant", "created_at"], ds.routines);
    await bulkInsert(t, "engagement_events", ["customer_id", "scan_id", "event_type", "event_props", "experiment_id", "variant", "occurred_at"], ds.events);
    await bulkInsert(t, "feedback", ["id", "customer_id", "product_id", "scan_id", "satisfaction_score", "perceived_improvement", "ease_of_use", "usage_duration", "liked_most", "improvement_areas", "positive_feedback", "improvement_feedback", "repurchase_intent", "submitted_at", "data_source"], ds.feedback);

    const classifications = ds.feedback.map((f) => {
      const c = classifyRules({
        positiveText: f.positive_feedback as string | null,
        improvementText: f.improvement_feedback as string | null,
        satisfaction: f.satisfaction_score as number | null,
      });
      return { feedback_id: f.id, ...c, classified_at: f.submitted_at };
    });
    await bulkInsert(t, "feedback_classifications", ["feedback_id", "main_theme", "themes", "negative_themes", "sentiment", "product_mentioned", "concern_mentioned", "category", "severity", "confidence", "classifier", "classified_at"], classifications);

    await seedStaff(t);
    await t.query(`insert into app_meta (key, value) values ('synthetic_seed', $1)`, [
      JSON.stringify({ seed: SEED, customers: ds.customers.length, scans: ds.scans.length, feedback: ds.feedback.length, generated_at: new Date().toISOString() }),
    ]);
  });

  await generateInsights(db);
  await seedRecommendations(db);
}

async function seedStaff(db: Db) {
  const pw = process.env.DEMO_STAFF_PASSWORD || "goat-demo";
  const users = [
    ["admin@goat.demo", "Asha (Admin)", "admin"],
    ["analyst@goat.demo", "Rohan (Growth analyst)", "analyst"],
    ["viewer@goat.demo", "Meera (Founder view)", "viewer"],
  ];
  for (const [email, name, role] of users) {
    await db.query(
      `insert into staff_users (email, display_name, role, password_hash) values ($1,$2,$3,$4) on conflict (email) do nothing`,
      [email, name, role, hashPassword(pw)],
    );
  }
}

async function seedExperiments(db: Db) {
  const rows = [
    {
      id: EXPERIMENT_IDS.conditionerEducation,
      experiment_name: "Conditioner routine education in the QR journey",
      hypothesis: "Customers who scan Bond Repair Shampoo (without a conditioner) are more likely to add the conditioner step if its role in the routine is explained clearly, without a hard sell.",
      target_segment: "QR participants who scanned Bond Repair Shampoo and had not scanned a conditioner",
      product_id: "bond-repair-shampoo",
      control_experience: "Routine shows a one-line optional next step: Bond Repair Conditioner (collapsed).",
      test_experience: "Routine shows an expanded card explaining where the conditioner fits, with approved usage steps, and says the step is optional.",
      start_date: "2026-08-20", end_date: "2027-01-31",
      primary_kpi: "Conditioner co-registration within 42 days of exposure (QR proxy)",
      secondary_kpis: ["Conditioner info-view rate", "Satisfaction of exposed customers", "Conditioner units per 100 shampoo units (needs order data)", "Incremental contribution per order vs control (needs finance data)"],
      baseline: "Control arm, measured live in this app",
      target: "+3 percentage points co-registration vs control, with no drop in satisfaction",
      actual_result: null, status: "running", conclusion: null, next_action: null,
      surface: "routine_conditioner_education", allocation_pct: 50, created_by: "analyst@goat.demo",
    },
    {
      id: EXPERIMENT_IDS.frizzListing,
      experiment_name: "Frizz-aware listing copy for Bond Repair Shampoo on Zepkit",
      hypothesis: "Setting clearer expectations for dry & frizzy shoppers on the listing improves their satisfaction without hurting conversion.",
      target_segment: "Zepkit shoppers searching frizz-related terms",
      product_id: "bond-repair-shampoo",
      control_experience: "Current listing title and images.",
      test_experience: "Listing that states the product's positioning plainly and shows the full routine (shampoo + conditioner) for dry & frizzy hair.",
      start_date: null, end_date: null,
      primary_kpi: "Satisfaction of dry & frizzy customers (QR feedback)",
      secondary_kpis: ["Product-page conversion (Zepkit data)", "Frizz-expectation complaint share", "Contribution per order"],
      baseline: "To be measured before launch", target: "No drop in conversion; satisfaction gap halved",
      actual_result: null, status: "draft", conclusion: null, next_action: "Brand team to approve copy; platform KAM to confirm A/B capability.",
      surface: null, allocation_pct: 50, created_by: "analyst@goat.demo",
    },
    {
      id: EXPERIMENT_IDS.duoVsStandalone,
      experiment_name: "Repair Duo vs standalone conditioner listing on Blipto",
      hypothesis: "Offering the conditioner inside a Repair Duo increases conditioner attachment versus a standalone listing alone.",
      target_segment: "Blipto shoppers buying Bond Repair Shampoo",
      product_id: "bond-repair-conditioner",
      control_experience: "Standalone conditioner listing only.",
      test_experience: "Repair Duo listing (shampoo + conditioner) alongside the standalone.",
      start_date: "2026-10-01", end_date: "2026-11-15",
      primary_kpi: "Conditioner units per 100 shampoo units",
      secondary_kpis: ["Contribution per order", "Duo share of orders"],
      baseline: "Entered manually from platform data", target: "+5 conditioner units per 100 shampoo units at equal or better contribution per order",
      actual_result: "See manually entered metrics (illustrative demo values).",
      status: "completed",
      conclusion: "DEMO ILLUSTRATION: attachment rose but contribution per order was flat within noise. A higher AOV is not proof of incremental profit.",
      next_action: "Keep the duo; do not add a deeper duo discount. Re-test with actual settlement data.",
      surface: null, allocation_pct: 50, created_by: "analyst@goat.demo",
    },
    {
      id: EXPERIMENT_IDS.reminderTiming,
      experiment_name: "Feedback reminder timing: day 21 vs day 35",
      hypothesis: "A later reminder gives slower-acting products time to show results, reducing 'too early to tell' answers without lowering response rates.",
      target_segment: "Customers who opted into follow-up reminders",
      product_id: null,
      control_experience: "Reminder about 21 days after the scan.",
      test_experience: "Reminder about 35 days after the scan.",
      start_date: null, end_date: null,
      primary_kpi: "Feedback response rate",
      secondary_kpis: ["Share of 'too early to tell'", "Satisfaction"],
      baseline: "Current response rate (measured in the dashboard)", target: "Response rate within 3 points of control",
      actual_result: null, status: "draft", conclusion: null, next_action: "Requires a connected messaging provider.",
      surface: null, allocation_pct: 50, created_by: "analyst@goat.demo",
    },
  ];
  await bulkInsert(db, "experiments", ["id", "experiment_name", "hypothesis", "target_segment", "product_id", "control_experience", "test_experience", "start_date", "end_date", "primary_kpi", "secondary_kpis", "baseline", "target", "actual_result", "status", "conclusion", "next_action", "surface", "allocation_pct", "created_by"], rows);
  await bulkInsert(db, "experiment_metrics", ["experiment_id", "metric_name", "control_value", "test_value", "control_n", "test_n", "measurement_period", "source", "note", "recorded_by"], [
    { experiment_id: EXPERIMENT_IDS.duoVsStandalone, metric_name: "Conditioner units per 100 shampoo units", control_value: 7.8, test_value: 12.1, control_n: 410, test_n: 395, measurement_period: "2026-10-01 to 2026-11-15", source: "manual_external", note: "ILLUSTRATIVE DEMO VALUE — not measured", recorded_by: "analyst@goat.demo" },
    { experiment_id: EXPERIMENT_IDS.duoVsStandalone, metric_name: "Contribution per order (INR)", control_value: 132, test_value: 136, control_n: 410, test_n: 395, measurement_period: "2026-10-01 to 2026-11-15", source: "manual_external", note: "ILLUSTRATIVE DEMO VALUE — not measured", recorded_by: "analyst@goat.demo" },
  ]);
}

async function seedRecommendations(db: Db) {
  const insights = await db.query<{ id: string; finding_key: string; title: string; observation: string }>(
    "select id, finding_key, title, observation from ai_insights",
  );
  const find = (pred: (k: string) => boolean) => insights.find((i) => pred(i.finding_key));
  const plan: { match: (k: string) => boolean; title: string; description: string; area: string; priority: string; history: [string, string][] }[] = [
    { match: (k) => k.startsWith("safety:"), title: "Route scalp-irritation reports to CX/safety review", description: "Every possible-irritation report is reviewed by a person, with batch code captured.", area: "cx", priority: "high", history: [["under_review", "CX lead assigned"], ["approved", "Process agreed"], ["in_progress", "Reviewing open reports"]] },
    { match: (k) => k.startsWith("emerging:packaging"), title: "Investigate conditioner cap leakage since mid-November", description: "Match complaint dates to batch codes and the cap supplier change.", area: "packaging", priority: "high", history: [["under_review", "Ops asked for batch data"]] },
    { match: (k) => k.includes("conditioner_routine"), title: "Clarify conditioner and mask step order in the QR routine and listing FAQ", description: "Customers are unsure about order and leave-on time. Use approved pack copy.", area: "product_education", priority: "medium", history: [["under_review", ""], ["approved", "Brand team to supply approved copy"]] },
    { match: (k) => k.includes("primary_concern:dry_frizzy"), title: "Set clearer expectations for dry & frizzy shoppers of Bond Repair Shampoo", description: "Test frizz-aware listing copy and a routine variant for this concern.", area: "listing_content", priority: "medium", history: [] },
    { match: (k) => k.includes("anti-dandruff"), title: "Share Anti-Dandruff efficacy themes with product development", description: "Persistent-dandruff complaints recur; review formulation and usage directions.", area: "product_development", priority: "low", history: [["under_review", ""], ["rejected", "Out of scope this quarter; revisit in Q2"]] },
  ];
  for (const p of plan) {
    const ins = find(p.match);
    const [row] = await db.query<{ id: string }>(
      `insert into recommendations (title, description, area, priority, status, source_insight_id, evidence_summary, owner, created_by)
       values ($1,$2,$3,$4,'new',$5,$6,$7,'analyst@goat.demo') returning id`,
      [p.title, p.description, p.area, p.priority, ins?.id ?? null, ins?.observation ?? null, p.area === "cx" ? "CX lead" : "Growth team"],
    );
    await db.query(`insert into recommendation_history (recommendation_id, from_status, to_status, note, changed_by) values ($1, null, 'new', 'Created from insight', 'analyst@goat.demo')`, [row.id]);
    let prev = "new";
    for (const [status, note] of p.history) {
      await db.query(`insert into recommendation_history (recommendation_id, from_status, to_status, note, changed_by) values ($1,$2,$3,$4,'admin@goat.demo')`, [row.id, prev, status, note || null]);
      prev = status;
    }
    await db.query(`update recommendations set status = $2 where id = $1`, [row.id, prev]);
    if (ins) await db.query(`update ai_insights set status = 'converted' where id = $1`, [ins.id]);
  }
}
