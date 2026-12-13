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
import { CAMPAIGNS, EXPERIMENT_IDS, REMINDER_OFFSETS_DAYS, REMINDER_PROGRAMME_ID, SEED, generateDataset } from "./generate";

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

/** Defaults GOAT can change in the dashboard. Proposed values, not legal advice. */
export const DEFAULT_RETENTION = [
  { data_category: "contact_details", retention_days: 30, measured_from: "consent_withdrawal", action: "delete", note: "Delete email/phone 30 days after the last message consent is withdrawn." },
  { data_category: "free_text_feedback", retention_days: 730, measured_from: "creation", action: "anonymise", note: "Blank the written comments after 24 months; keep the structured answers and theme tags." },
  { data_category: "journey_records", retention_days: 730, measured_from: "last_activity", action: "delete", note: "Delete the customer record (and everything linked to it) 24 months after the last interaction." },
  { data_category: "engagement_events", retention_days: 730, measured_from: "creation", action: "delete", note: "Delete clickstream events after 24 months." },
  { data_category: "reminder_messages", retention_days: 365, measured_from: "creation", action: "delete", note: "Delete message logs after 12 months (the holdout assignment is kept until the analysis closes)." },
  { data_category: "access_logs", retention_days: 1095, measured_from: "creation", action: "delete", note: "Keep staff access logs for 3 years for accountability." },
];

export async function seedProgrammeDefaults(db: Db, demo: boolean) {
  for (const r of DEFAULT_RETENTION) {
    await db.query(
      `insert into retention_policies (data_category, retention_days, measured_from, action, note, updated_by) values ($1,$2,$3,$4,$5,'seed')
       on conflict (data_category) do nothing`,
      [r.data_category, r.retention_days, r.measured_from, r.action, r.note],
    );
  }
  await db.query(
    `insert into reminder_programmes (id, name, status, reminder_arm_pct, schedule_offsets_days, started_on, updated_by)
     values ($1, 'Reorder reminders with 50/50 holdout', $2, 50, $3, $4, 'seed') on conflict (id) do nothing`,
    [REMINDER_PROGRAMME_ID, demo ? "active" : "draft", REMINDER_OFFSETS_DAYS, demo ? "2026-10-01" : null],
  );
  await db.query(
    `insert into app_meta (key, value) values ('measurement_programme', $1) on conflict (key) do nothing`,
    [JSON.stringify({
      launch_date: demo ? "2026-10-01" : null,
      engagement_only_days: 90,
      repeat_read_from_months: 6,
      repeat_read_to_months: 9,
      baseline_repeat_rate: 0.22,
      target_repeat_rate: 0.3,
      alpha: 0.05,
      power: 0.8,
      note: "Baseline and target follow the red-team power example (22% to 30%) [Model]. Replace with GOAT's D2C repeat data.",
    })],
  );
  await db.query(
    `insert into app_meta (key, value) values ('attribution_capabilities', $1) on conflict (key) do nothing`,
    [JSON.stringify({
      zepkit: { coupon_codes: "unknown", repeat_reports: "unknown", pin_code_reports: "unknown" },
      blipto: { coupon_codes: "unknown", repeat_reports: "unknown", pin_code_reports: "unknown" },
      instakit: { coupon_codes: "unknown", repeat_reports: "unknown", pin_code_reports: "unknown" },
      goat_website: { coupon_codes: "yes", repeat_reports: "not_connected", pin_code_reports: "not_connected" },
    })],
  );
}

export async function ensureSeeded(db: Db) {
  await seedReferenceData(db);
  const done = await db.query("select 1 from app_meta where key = 'synthetic_seed'");
  if (done.length) return;

  const ds = generateDataset(SEED);
  await db.tx(async (t) => {
    await bulkInsert(t, "customers", ["id", "anonymous_id", "data_source", "created_at", "age_confirmed_at"], ds.customers);
    await bulkInsert(t, "customer_contacts", ["customer_id", "email", "phone", "preferred_channel", "created_at"], ds.contacts);
    await bulkInsert(t, "qr_scans", ["id", "customer_id", "product_id", "campaign_id", "scanned_at", "data_source"], ds.scans);
    await bulkInsert(t, "customer_profiles", ["customer_id", "primary_concern", "secondary_concern", "pin_code", "updated_at"], ds.profiles);
    await bulkInsert(t, "consent_records", ["id", "customer_id", "consent_type", "consent_status", "consent_text_version", "consent_timestamp", "withdrawal_timestamp", "withdrawal_method", "data_source"], ds.consents);

    await seedExperiments(t);
    await seedProgrammeDefaults(t, true);
    await t.query(`update reminder_programmes set experiment_id = $1 where id = $2`, [EXPERIMENT_IDS.reminderHoldout, REMINDER_PROGRAMME_ID]);
    await bulkInsert(t, "reminder_assignments", ["id", "programme_id", "customer_id", "scan_id", "product_id", "campaign_id", "arm", "bucket", "assignment_method", "assigned_at", "schedule_offsets_days", "withdrawn_at", "data_source"], ds.assignments);
    await bulkInsert(t, "reminder_messages", ["id", "kind", "customer_id", "assignment_id", "arm", "scan_id", "sequence", "due_at", "status", "status_reason", "channel", "provider", "sent_at", "delivered_at", "link_token", "first_clicked_at", "click_count", "data_source", "created_at"], ds.messages);
    await bulkInsert(t, "qr_shipments", ["id", "campaign_id", "shipped_on", "units", "source", "note", "entered_by", "data_source", "entered_at"], ds.shipments);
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
  await linkInsightsToExperiments(db);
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

const X = EXPERIMENT_IDS;
async function seedExperiments(db: Db) {
  const base = { secondary_kpis: [] as string[], actual_result: null, conclusion: null, surface: null, allocation_pct: 50, created_by: "analyst@goat.demo" };
  const rows = [
    {
      ...base,
      id: X.conditionerEducation,
      experiment_name: "Conditioner routine messaging in the QR journey",
      hypothesis: "Explaining where the conditioner fits in the routine (without a hard sell) makes Bond Repair Shampoo customers more likely to engage with the conditioner step.",
      target_segment: "QR participants who scanned Bond Repair Shampoo (not a Repair Duo pack) and had not scanned a conditioner",
      product_id: "bond-repair-shampoo",
      control_experience: "Routine shows a one-line optional next step: Bond Repair Conditioner (collapsed).",
      test_experience: "Routine shows an expanded card explaining where the conditioner fits, with approved usage steps, and says the step is optional.",
      start_date: "2026-08-20", end_date: "2027-01-31", readable_from: "2026-10-01",
      measurement_level: "engagement", execution: "in_product",
      primary_kpi: "Conditioner information opened (engagement)",
      secondary_kpis: ["Later conditioner QR scan within 42 days (engagement proxy, NOT a purchase)", "Satisfaction of exposed respondents (feedback)", "Conditioner attach in verified orders (behaviour, needs coupon/order data)"],
      baseline: "Control arm, measured live in this app",
      target: "+10 points information opened; no drop in satisfaction",
      status: "running", next_action: "Keep running; read the behaviour outcome only through the reminder holdout or verified order data.",
      surface: "routine_conditioner_education",
    },
    {
      ...base,
      id: X.damageListing,
      experiment_name: "Damage-repair listing communication: damaged + dry & frizzy title",
      hypothesis: "A listing that states plainly what Bond Repair Shampoo is for, and shows the shampoo + conditioner routine for dry & frizzy hair, sets clearer expectations for shoppers with that concern.",
      target_segment: "Zepkit shoppers landing on the Bond Repair Shampoo listing",
      product_id: "bond-repair-shampoo",
      control_experience: "Current listing title, images and description.",
      test_experience: "Title 'damaged, dry & frizzy hair, bond repair, rice protein'; routine image with the conditioner as step 2.",
      start_date: null, end_date: null, readable_from: null,
      measurement_level: "feedback", execution: "listing",
      primary_kpi: "Satisfaction of respondents whose main concern is dry & frizzy (QR feedback)",
      secondary_kpis: ["Product-page conversion (Zepkit console)", "Frizz-expectation complaint share (feedback)"],
      baseline: "Measure 4 weeks of current listing first", target: "Satisfaction gap halved with no drop in conversion",
      status: "draft", next_action: "Brand team to approve copy (claims need substantiation); KAM to confirm whether listing A/B or sequential test is possible.",
    },
    {
      ...base,
      id: X.duoIncrementality,
      experiment_name: "Repair Duo incrementality on Blipto (red-team Experiment 2)",
      hypothesis: "A Repair Duo listing adds conditioner sales that would not otherwise happen, rather than repackaging baskets that already contained both products.",
      target_segment: "Blipto shoppers buying Bond Repair Shampoo; Zepkit (no duo) as comparison",
      product_id: "bond-repair-conditioner",
      control_experience: "Zepkit over the same windows: standalone conditioner listing only.",
      test_experience: "Blipto from Day 31: Repair Duo listing alongside the standalone conditioner.",
      start_date: "2026-11-01", end_date: "2026-12-15", readable_from: "2026-12-15",
      measurement_level: "behaviour", execution: "platform_assortment",
      primary_kpi: "Conditioner attach per 100 shampoo-buying orders (platform sales report)",
      secondary_kpis: ["Contribution per shampoo-buying order", "Duo vs shampoo cost per order", "Change in separate-basket co-purchase (cannibalisation estimate)"],
      baseline: "Blipto Days 0–30 and Zepkit over the same windows (enter from platform reports)",
      target: "Attach rises vs baseline AND estimated cannibalisation below ~1/3 of duo buyers",
      status: "running", next_action: "Enter platform sales reports at Day 75. Two platforms are an imperfect control.",
    },
    {
      ...base,
      id: X.reminderHoldout,
      experiment_name: "Reorder reminders vs randomised no-reminder holdout",
      hypothesis: "Among customers who opt into marketing reminders, receiving a reminder about 4 weeks after the scan increases verified repeat purchase compared with an equivalent randomised group that receives none.",
      target_segment: "Customers who explicitly opted into routine tips & reorder reminders (from 2026-10-01)",
      product_id: null,
      control_experience: "Holdout: no reorder reminder (feedback check-in only if separately consented).",
      test_experience: "One reminder about 28 days after the scan with a link to the same platform's listing (schedule configurable).",
      start_date: "2026-10-01", end_date: null, readable_from: "2027-04-01",
      measurement_level: "incrementality", execution: "reminders",
      primary_kpi: "Verified repeat-order rate per arm (per-group coupon codes or order integration)",
      secondary_kpis: ["Reminder delivery and click-through (intent)", "Consent withdrawal rate by arm"],
      baseline: "22% repeat (red-team power example [Model]; replace with GOAT D2C data)",
      target: "30% repeat in the reminder arm (≈470 customers per arm needed for 80% power)",
      status: "running", next_action: "Request per-arm coupon codes from Zepkit and Blipto KAMs; without them, behaviour stays unavailable.",
    },
    {
      ...base,
      id: X.riceVsBond,
      experiment_name: "Rice-protein-led vs bond-repair-led messaging",
      hypothesis: "Leading with rice protein (used by 1 of 60 premium damage listings) differentiates GOAT better than 'bond repair' (a crowded claim) and lifts click-through on need terms.",
      target_segment: "Zepkit need-term search ads (inside red-team Experiment 1, if traffic allows)",
      product_id: "bond-repair-shampoo",
      control_experience: "Ad and listing headline led by 'bond repair'.",
      test_experience: "Ad and listing headline led by 'rice protein'.",
      start_date: null, end_date: null, readable_from: null,
      measurement_level: "intent", execution: "search_ads",
      primary_kpi: "Click-through and orders per 1,000 impressions on need terms (ads console)",
      secondary_kpis: ["Cost per order", "Which claim customers repeat in feedback (feedback)"],
      baseline: "Weeks with the bond-repair headline", target: "Click-through ≥ control at equal or lower cost per order",
      status: "draft", next_action: "Needs claim substantiation for 'rice protein + peptide' from GOAT's regulatory adviser before launch. Sequential test: weaker evidence.",
    },
    {
      ...base,
      id: X.objections,
      experiment_name: "Answer the top recurring objection (low lather) in the routine and listing FAQ",
      hypothesis: "Some Bond Repair Shampoo customers may read low lather as 'not cleaning'. Explaining how much to use and what foam to expect (approved copy) may reduce how often this objection recurs.",
      target_segment: "Bond Repair Shampoo customers in the QR journey",
      product_id: "bond-repair-shampoo",
      control_experience: "Current routine text.",
      test_experience: "One-line lather explainer and amount guidance from approved pack copy, in the routine and the listing FAQ.",
      start_date: null, end_date: null, readable_from: null,
      measurement_level: "feedback", execution: "in_product",
      primary_kpi: "Share of written feedback raising the objection (feedback)",
      secondary_kpis: ["Ease-of-use answers 'okay' or 'difficult'"],
      baseline: "Current complaint share (see Feedback page)", target: "Complaint share down by a third",
      status: "draft", next_action: "Brand team to supply approved copy; then randomise in-product.",
    },
  ];
  await bulkInsert(db, "experiments", ["id", "experiment_name", "hypothesis", "target_segment", "product_id", "control_experience", "test_experience", "start_date", "end_date", "readable_from", "measurement_level", "execution", "primary_kpi", "secondary_kpis", "baseline", "target", "actual_result", "status", "conclusion", "next_action", "surface", "allocation_pct", "created_by"], rows);
}

async function linkInsightsToExperiments(db: Db) {
  const links: [string, string][] = [
    [X.damageListing, "sat:bond-repair-shampoo:primary_concern:dry_frizzy"],
    [X.objections, "theme:bond-repair-shampoo:texture_lather"],
  ];
  for (const [exp, key] of links) {
    const [ins] = await db.query<{ id: string }>("select id from ai_insights where finding_key = $1 order by generated_at desc limit 1", [key]);
    if (!ins) continue;
    await db.query("update experiments set source_insight_id = $1 where id = $2", [ins.id, exp]);
    await db.query("update ai_insights set status = 'converted' where id = $1", [ins.id]);
  }
}

async function seedRecommendations(db: Db) {
  const insights = await db.query<{ id: string; finding_key: string; title: string; observation: string }>(
    "select id, finding_key, title, observation from ai_insights",
  );
  const find = (pred: (k: string) => boolean) => insights.find((i) => pred(i.finding_key));
  const plan: { match: (k: string) => boolean; title: string; description: string; area: string; priority: string; history: [string, string][] }[] = [
    { match: (k) => k.startsWith("safety:"), title: "Route scalp-irritation reports to CX/safety review", description: "Every possible-irritation report is reviewed by a person, with batch code captured.", area: "cx", priority: "high", history: [["under_review", "CX lead assigned"], ["approved", "Process agreed"], ["in_progress", "Reviewing open reports"]] },
    { match: (k) => k.startsWith("emerging:packaging"), title: "Investigate conditioner cap leakage since mid-November", description: "Match complaint dates to batch codes and the cap supplier change.", area: "packaging", priority: "high", history: [["under_review", "Ops asked for batch data"]] },
    { match: (k) => k.includes("texture_lather"), title: "Explain lather expectations for Bond Repair Shampoo in the routine and listing FAQ", description: "Low lather is a recurring objection. Use approved pack copy for amount and foam expectations.", area: "product_education", priority: "medium", history: [["under_review", ""], ["approved", "Brand team to supply approved copy"]] },
    { match: (k) => k.includes("primary_concern:dry_frizzy"), title: "Set clearer expectations for dry & frizzy shoppers of Bond Repair Shampoo", description: "Test frizz-aware listing copy and a routine variant for this concern.", area: "listing_content", priority: "medium", history: [] },
    { match: (k) => k.includes("rosemary-hairfall-shampoo:fragrance"), title: "Describe Rosemary shampoo fragrance strength honestly on listings", description: "Fragrance opinions are split; set expectations rather than reformulate now.", area: "listing_content", priority: "low", history: [["under_review", ""], ["rejected", "Out of scope this quarter; revisit in Q2"]] },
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
