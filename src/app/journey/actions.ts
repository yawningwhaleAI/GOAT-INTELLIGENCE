"use server";
/**
 * Server actions for the customer QR journey. Every input is validated; every write is scoped to the
 * anonymous customer in this device's cookie. Data collected is the minimum the product needs:
 * product + QR campaign (from the code), main concern, optional second concern, optional pin code,
 * optional feedback, and consent decisions with timestamps. Consents are unbundled and never pre-ticked.
 */
import { z } from "zod";
import { getDb } from "@/lib/db";
import { CONCERNS, IMPROVEMENT, EASE, USAGE_DURATION, LIKED, IMPROVE_AREAS, INTENT, PIN_RE } from "@/lib/domain";
import { CURRENT_CONSENT } from "@/content/privacy";
import { currentCustomer, ensureCustomer, entrySource, feedbackScan, ownedScan } from "@/lib/customer";
import { buildRoutine, type Routine } from "@/lib/routine";
import { assignConditionerEducation, liveProductContent } from "@/lib/experiments";
import { assignToHoldout, scheduleFeedbackCheckIn, withdrawConsent } from "@/lib/reminders";
import { classifyFeedback } from "@/lib/ai/classify";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const sourceFor = (c: { data_source: string }) => (c.data_source === "synthetic" ? "demo_entry" : entrySource());

/* ---------- 1. Start: age gate + personalisation notice ---------- */
const StartSchema = z.object({
  campaignId: z.string().max(40).nullable(),
  productId: z.string().max(60).nullable(),
  ageConfirmed: z.literal(true),
  agreed: z.literal(true),
});

export async function startJourney(input: z.infer<typeof StartSchema>): Promise<Result<{ scanId: string }>> {
  const p = StartSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Please confirm you are 18 or older and agree to the notice to continue." };
  const db = await getDb();
  let productId = p.data.productId;
  let campaignId: string | null = null;
  if (p.data.campaignId) {
    const [c] = await db.query<{ id: string; product_id: string }>("select id, product_id from qr_campaigns where id = $1 and active", [p.data.campaignId]);
    if (!c) return { ok: false, error: "This QR code is not recognised." };
    campaignId = c.id;
    productId = c.product_id;
  }
  const [prod] = await db.query<{ id: string }>("select id from products where id = $1 and active", [productId]);
  if (!prod) return { ok: false, error: "Please choose your product." };

  const customer = await ensureCustomer();
  const source = sourceFor(customer);
  await db.query("update customers set age_confirmed_at = coalesce(age_confirmed_at, now()) where id = $1", [customer.id]);
  const [scan] = await db.query<{ id: string }>(
    `insert into qr_scans (customer_id, product_id, campaign_id, data_source) values ($1,$2,$3,$4) returning id`,
    [customer.id, prod.id, campaignId, source],
  );
  const has = await db.query(
    `select 1 from consent_records where customer_id = $1 and consent_type = 'personalisation' and consent_status = 'granted' and withdrawal_timestamp is null`,
    [customer.id],
  );
  if (!has.length) {
    await db.query(
      `insert into consent_records (customer_id, consent_type, consent_status, consent_text_version, data_source) values ($1,'personalisation','granted',$2,$3)`,
      [customer.id, CURRENT_CONSENT.personalisation, source],
    );
  }
  await db.query(`insert into engagement_events (customer_id, scan_id, event_type) values ($1,$2,'journey_started')`, [customer.id, scan.id]);
  return { ok: true, scanId: scan.id };
}

/* ---------- 2. Concern profile (minimal) ---------- */
const ProfileSchema = z.object({
  scanId: z.string().uuid(),
  primaryConcern: z.enum(CONCERNS),
  secondaryConcern: z.enum(CONCERNS).nullable(),
  pinCode: z.string().trim().regex(PIN_RE, "Pin code must be 6 digits").nullable(),
});

export async function saveProfile(input: z.infer<typeof ProfileSchema>): Promise<Result> {
  const p = ProfileSchema.safeParse({ ...input, pinCode: input.pinCode?.trim() ? input.pinCode.trim() : null });
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message === "Pin code must be 6 digits" ? "Pin code must be 6 digits (or leave it blank)." : "Please check your answers." };
  const scan = await ownedScan(p.data.scanId);
  if (!scan) return { ok: false, error: "Session expired. Please scan again." };
  const d = p.data;
  const db = await getDb();
  await db.query(
    `insert into customer_profiles (customer_id, primary_concern, secondary_concern, pin_code, updated_at)
     values ($1,$2,$3,$4, now())
     on conflict (customer_id) do update set primary_concern = excluded.primary_concern, secondary_concern = excluded.secondary_concern,
       pin_code = excluded.pin_code, updated_at = now()`,
    [scan.customer_id, d.primaryConcern, d.secondaryConcern && d.secondaryConcern !== d.primaryConcern ? d.secondaryConcern : null, d.pinCode],
  );
  await db.query(`insert into engagement_events (customer_id, scan_id, event_type) values ($1,$2,'profile_completed')`, [scan.customer_id, scan.id]);
  return { ok: true };
}

/* ---------- 3. Product confirmation + routine ---------- */
export async function confirmProductAndGetRoutine(input: { scanId: string }): Promise<Result<{ routine: Routine; routineId: string }>> {
  const p = z.object({ scanId: z.string().uuid() }).safeParse(input);
  if (!p.success) return { ok: false, error: "Invalid request." };
  const scan = await ownedScan(p.data.scanId);
  if (!scan) return { ok: false, error: "Session expired. Please scan again." };
  const db = await getDb();
  const [already] = await db.query<{ id: string; routine_content: Routine }>("select id, routine_content from routines where scan_id = $1 order by created_at desc limit 1", [scan.id]);
  if (already) return { ok: true, routine: already.routine_content, routineId: already.id };

  await db.query(`insert into engagement_events (customer_id, scan_id, event_type) values ($1,$2,'product_confirmed')`, [scan.customer_id, scan.id]);
  const [profile] = await db.query<{ primary_concern: string | null }>("select primary_concern from customer_profiles where customer_id = $1", [scan.customer_id]);
  const owned = (await db.query<{ product_id: string }>("select distinct product_id from qr_scans where customer_id = $1 and scanned_at <= $2", [scan.customer_id, scan.scanned_at])).map((r) => r.product_id);
  const assignment = await assignConditionerEducation(db, { customerId: scan.customer_id, productId: scan.product_id, campaignId: scan.campaign_id, ownedProductIds: owned.filter((x) => x !== scan.product_id) });
  const contentById = await liveProductContent(db);
  const [prod] = await db.query<{ content_version: number }>("select content_version from products where id = $1", [scan.product_id]);
  const routine = buildRoutine({
    productId: scan.product_id,
    concern: (profile?.primary_concern as Routine["concern"]) ?? null,
    ownedProductIds: owned,
    conditionerEducationVariant: assignment?.variant ?? null,
    contentById,
  });
  const [row] = await db.query<{ id: string }>(
    `insert into routines (customer_id, product_id, scan_id, routine_content, content_version, experiment_id, variant) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
    [scan.customer_id, scan.product_id, scan.id, JSON.stringify(routine), prod.content_version, assignment?.experimentId ?? null, assignment?.variant ?? null],
  );
  if (assignment) {
    await db.query(`insert into engagement_events (customer_id, scan_id, event_type, experiment_id, variant) values ($1,$2,'experiment_exposure',$3,$4)`,
      [scan.customer_id, scan.id, assignment.experimentId, assignment.variant]);
  }
  await db.query(`insert into engagement_events (customer_id, scan_id, event_type, experiment_id, variant) values ($1,$2,'routine_viewed',$3,$4)`,
    [scan.customer_id, scan.id, assignment?.experimentId ?? null, assignment?.variant ?? null]);
  return { ok: true, routine, routineId: row.id };
}

const TRACKABLE = ["routine_step_expanded", "conditioner_info_viewed", "education_viewed", "product_link_clicked", "feedback_started"] as const;
export async function trackEvent(input: { scanId: string; type: (typeof TRACKABLE)[number] }): Promise<Result> {
  const p = z.object({ scanId: z.string().uuid(), type: z.enum(TRACKABLE) }).safeParse(input);
  if (!p.success) return { ok: false, error: "Invalid event." };
  const scan = await ownedScan(p.data.scanId);
  if (!scan) return { ok: false, error: "Unknown scan." };
  const db = await getDb();
  const [r] = await db.query<{ experiment_id: string | null; variant: string | null }>(
    "select experiment_id, variant from routines where scan_id = $1 order by created_at desc limit 1", [scan.id]);
  const exp = p.data.type === "conditioner_info_viewed" ? r : null;
  await db.query(`insert into engagement_events (customer_id, scan_id, event_type, experiment_id, variant) values ($1,$2,$3,$4,$5)`,
    [scan.customer_id, scan.id, p.data.type, exp?.experiment_id ?? null, exp?.variant ?? null]);
  return { ok: true };
}

/* ---------- 4. Message preferences (unbundled; marketing separate) ---------- */
const PrefSchema = z.object({
  scanId: z.string().uuid(),
  feedbackCheckIn: z.boolean(),
  marketingReminders: z.boolean(),
  channel: z.enum(["email", "whatsapp"]).nullable(),
  contact: z.string().trim().max(120).nullable(),
});

export async function savePreferences(input: z.infer<typeof PrefSchema>): Promise<Result<{ arm?: string }>> {
  const p = PrefSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Please check your details." };
  const d = p.data;
  const scan = await ownedScan(d.scanId);
  const c = await currentCustomer();
  if (!c || !scan) return { ok: false, error: "Session expired." };
  const wantsAny = d.feedbackCheckIn || d.marketingReminders;
  if (wantsAny) {
    if (!d.channel || !d.contact) return { ok: false, error: "Add an email or WhatsApp number so we can send the message you asked for." };
    const okEmail = d.channel === "email" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.contact);
    const okPhone = d.channel === "whatsapp" && /^\+?[0-9][0-9\s-]{8,15}$/.test(d.contact);
    if (!okEmail && !okPhone) return { ok: false, error: d.channel === "email" ? "Please enter a valid email." : "Please enter a valid phone number." };
  }
  const db = await getDb();
  const source = sourceFor(c);
  const active = async (type: string) =>
    (await db.query(`select 1 from consent_records where customer_id = $1 and consent_type = $2 and consent_status = 'granted' and withdrawal_timestamp is null`, [c.id, type])).length > 0;

  let arm: string | undefined;
  for (const [type, want] of [["follow_up_reminders", d.feedbackCheckIn], ["marketing_reminders", d.marketingReminders]] as const) {
    const has = await active(type);
    if (want && !has) {
      await db.query(`insert into consent_records (customer_id, consent_type, consent_status, consent_text_version, data_source) values ($1,$2,'granted',$3,$4)`,
        [c.id, type, CURRENT_CONSENT[type], source]);
    } else if (!want && has) {
      await withdrawConsent(db, c.id, type, "self_service");
    } else if (!want && !has) {
      await db.query(`insert into consent_records (customer_id, consent_type, consent_status, consent_text_version, data_source) values ($1,$2,'declined',$3,$4)`,
        [c.id, type, CURRENT_CONSENT[type], source]);
    }
  }
  if (wantsAny && d.contact && d.channel) {
    await db.query(
      `insert into customer_contacts (customer_id, email, phone, preferred_channel) values ($1,$2,$3,$4)
       on conflict (customer_id) do update set email = excluded.email, phone = excluded.phone, preferred_channel = excluded.preferred_channel`,
      [c.id, d.channel === "email" ? d.contact : null, d.channel === "whatsapp" ? d.contact : null, d.channel],
    );
  }
  const scannedAt = new Date(scan.scanned_at);
  if (d.feedbackCheckIn) await scheduleFeedbackCheckIn(db, { customerId: c.id, scanId: scan.id, scannedAt, channel: d.channel, dataSource: source });
  if (d.marketingReminders) {
    const r = await assignToHoldout(db, { customerId: c.id, scanId: scan.id, productId: scan.product_id, campaignId: scan.campaign_id, scannedAt, dataSource: source, channel: d.channel });
    if (r.assigned) arm = r.arm;
  }
  return { ok: true, arm };
}

/* ---------- 5. Feedback (no incentives; all fields optional except the product) ---------- */
const FeedbackSchema = z.object({
  scanId: z.string().uuid(),
  /** Check-in link token: lets the person answer from the device the message opened on. */
  token: z.string().max(80).nullable().optional(),
  satisfaction: z.number().int().min(1).max(5).nullable(),
  improvement: z.enum(IMPROVEMENT).nullable(),
  ease: z.enum(EASE).nullable(),
  duration: z.enum(USAGE_DURATION).nullable(),
  liked: z.array(z.enum(LIKED)).max(LIKED.length),
  improveAreas: z.array(z.enum(IMPROVE_AREAS)).max(IMPROVE_AREAS.length),
  positiveText: z.string().trim().max(1000).nullable(),
  improvementText: z.string().trim().max(1000).nullable(),
  intent: z.enum(INTENT).nullable(),
});

export async function submitFeedback(input: z.infer<typeof FeedbackSchema>): Promise<Result> {
  const p = FeedbackSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Please check your answers." };
  const d = p.data;
  const db = await getDb();
  const scan = await feedbackScan(d.scanId, d.token ?? null);
  if (!scan) return { ok: false, error: "We could not find this product on this device." };
  const [c] = await db.query<{ data_source: string }>("select data_source from customers where id = $1", [scan.customer_id]);
  const [dup] = await db.query("select 1 from feedback where scan_id = $1", [scan.id]);
  if (dup) return { ok: false, error: "You have already shared feedback for this pack. Thank you." };
  const [row] = await db.query<{ id: string }>(
    `insert into feedback (customer_id, product_id, scan_id, satisfaction_score, perceived_improvement, ease_of_use, usage_duration, liked_most,
       improvement_areas, positive_feedback, improvement_feedback, repurchase_intent, data_source)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
    [scan.customer_id, scan.product_id, scan.id, d.satisfaction, d.improvement, d.ease, d.duration, d.liked, d.improveAreas,
      d.positiveText || null, d.improvementText || null, d.intent, sourceFor(c ?? { data_source: "demo_entry" })],
  );
  const cl = await classifyFeedback({ positiveText: d.positiveText || null, improvementText: d.improvementText || null, satisfaction: d.satisfaction });
  await db.query(
    `insert into feedback_classifications (feedback_id, main_theme, themes, negative_themes, sentiment, product_mentioned, concern_mentioned, category, severity, confidence, classifier)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [row.id, cl.main_theme, cl.themes, cl.negative_themes, cl.sentiment, cl.product_mentioned, cl.concern_mentioned, cl.category, cl.severity, cl.confidence, cl.classifier],
  );
  await db.query(`insert into engagement_events (customer_id, scan_id, event_type) values ($1,$2,'feedback_submitted')`, [scan.customer_id, scan.id]);
  return { ok: true };
}
