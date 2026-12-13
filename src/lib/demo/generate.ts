/**
 * Reproducible synthetic dataset for the demo (seed + fixed calendar => identical output).
 *
 * Scenario (assumptions, not GOAT facts), aligned with the red-team review:
 *  - QR programme starts on D2C packs on 2026-07-01.
 *  - Quick-commerce launch (Day 0) = 2026-10-01: Zepkit + Blipto, SAME assortment on both
 *    (250 ml shampoo + 200 ml standalone conditioner).
 *  - Repair Duo = experiment on Blipto only, from Day 31 (2026-11-01).
 *  - Instakit opens at Day 61 (2026-12-01), gated Wave 2.
 *  - Marketing-reminder consent is offered from Day 0; opt-ins are randomised 50/50 into reminder vs holdout.
 *  - Product mix on D2C follows the brand brief's revenue shares [B].
 *  - Satisfaction baselines loosely track the brief's ratings [B] (Anti-Dandruff weakest, Mask strongest).
 *  - Data minimisation: no hair type, treatments or purchase channel; optional pin code only.
 *
 * Patterns planted so the analytics have something real to find (and noise to resist):
 *  1. Bond Repair Shampoo buyers whose main concern is dry/frizzy hair are less satisfied.
 *  2. Conditioner routine confusion among conditioner/mask users -> lower ease of use.
 *  3. Split fragrance opinions (esp. Rosemary): some love it, some find it too strong.
 *  4. A conditioner cap-leak packaging issue that EMERGES after 2026-11-10.
 *  5. Hair-fall and dandruff expectation gaps; rare scalp-irritation reports (safety signal).
 *  6. Price sensitivity higher on quick-commerce channels, highest on Instakit.
 *  7. A live in-product experiment (conditioner routine education): large engagement effect, no clear behaviour effect.
 *  8. Postal region carries NO planted effect (a check that the analytics do not invent one).
 */
import { Rng, bucket } from "./rng";
import { NEGATIVE, POSITIVE, FILLER } from "./phrases";
import { buildRoutine } from "@/lib/routine";
import type { Concern, Theme } from "@/lib/domain";
import { CURRENT_CONSENT } from "@/content/privacy";

export const SEED = 20260701;
export const N_CUSTOMERS = 1250; // ~1,000 complete hair profiles
export const DAY = 86_400_000;
export const START = Date.UTC(2026, 6, 1); // 2026-07-01
export const AS_OF = Date.UTC(2026, 11, 12, 18, 0); // data snapshot: 2026-12-12
export const QC_START = Date.UTC(2026, 9, 1); // Day 0 of the quick-commerce launch and of the reminder holdout
const DUO_START = Date.UTC(2026, 10, 1); // Day 31
const INSTAKIT_START = Date.UTC(2026, 11, 1); // Day 61
const LEAK_BATCH = Date.UTC(2026, 10, 10);
export const EXPERIMENT_START = Date.UTC(2026, 7, 20); // 2026-08-20

type P = "bond-repair-shampoo" | "bond-repair-conditioner" | "rosemary-hairfall-shampoo" | "anti-dandruff-shampoo" | "bond-repair-mask";
const BRS: P = "bond-repair-shampoo", BRC: P = "bond-repair-conditioner", RHS: P = "rosemary-hairfall-shampoo",
  ADS: P = "anti-dandruff-shampoo", BRM: P = "bond-repair-mask";

export const CAMPAIGNS = [
  { id: "d2c-brs", product_id: BRS, channel: "goat_website", label: "D2C packs — Bond Repair Shampoo", started_on: "2026-07-01" },
  { id: "d2c-brc", product_id: BRC, channel: "goat_website", label: "D2C packs — Bond Repair Conditioner", started_on: "2026-07-01" },
  { id: "d2c-rhs", product_id: RHS, channel: "goat_website", label: "D2C packs — Rosemary Hairfall Shampoo", started_on: "2026-07-01" },
  { id: "d2c-ads", product_id: ADS, channel: "goat_website", label: "D2C packs — Anti-Dandruff Shampoo", started_on: "2026-07-01" },
  { id: "d2c-brm", product_id: BRM, channel: "goat_website", label: "D2C packs — Bond Repair Hair Mask", started_on: "2026-07-01" },
  { id: "zep-brs", product_id: BRS, channel: "zepkit", label: "Zepkit stock — Bond Repair Shampoo", started_on: "2026-10-01" },
  { id: "zep-brc", product_id: BRC, channel: "zepkit", label: "Zepkit stock — Bond Repair Conditioner", started_on: "2026-10-01" },
  { id: "blp-brs", product_id: BRS, channel: "blipto", label: "Blipto stock — Bond Repair Shampoo", started_on: "2026-10-01" },
  { id: "blp-brc", product_id: BRC, channel: "blipto", label: "Blipto stock — Bond Repair Conditioner", started_on: "2026-10-01" },
  { id: "blp-duo-brs", product_id: BRS, channel: "blipto", label: "Blipto Repair Duo (experiment) — shampoo pack", started_on: "2026-11-01", bundle: "repair_duo" },
  { id: "blp-duo-brc", product_id: BRC, channel: "blipto", label: "Blipto Repair Duo (experiment) — conditioner pack", started_on: "2026-11-01", bundle: "repair_duo" },
  { id: "ins-brs", product_id: BRS, channel: "instakit", label: "Instakit stock — Bond Repair Shampoo", started_on: "2026-12-01" },
  { id: "ins-brc", product_id: BRC, channel: "instakit", label: "Instakit stock — Bond Repair Conditioner", started_on: "2026-12-01" },
] as const;
type CampaignId = (typeof CAMPAIGNS)[number]["id"];
const CAMPAIGN = Object.fromEntries(CAMPAIGNS.map((c) => [c.id, c])) as Record<CampaignId, (typeof CAMPAIGNS)[number]>;

export const EXPERIMENT_IDS = {
  conditionerEducation: "6f1c2d3e-0a1b-4c2d-8e3f-000000000001",
  damageListing: "6f1c2d3e-0a1b-4c2d-8e3f-000000000002",
  duoIncrementality: "6f1c2d3e-0a1b-4c2d-8e3f-000000000003",
  reminderHoldout: "6f1c2d3e-0a1b-4c2d-8e3f-000000000004",
  riceVsBond: "6f1c2d3e-0a1b-4c2d-8e3f-000000000005",
  objections: "6f1c2d3e-0a1b-4c2d-8e3f-000000000006",
};
export const REMINDER_PROGRAMME_ID = "reorder-reminders";
export const REMINDER_OFFSETS_DAYS = [28];

/** Synthetic pin codes: metro-weighted 3-digit prefixes + random suffix. Fictional, not real customers. */
const PIN_PREFIX: Record<string, number> = { "110": 14, "122": 6, "201": 5, "400": 12, "411": 7, "560": 15, "500": 9, "600": 8, "700": 7, "380": 5, "302": 4, "226": 3, "682": 3, "751": 2 };

/* ---------- distributions ---------- */
const CONCERN_BY_PRODUCT: Record<P, Partial<Record<Concern, number>>> = {
  [BRS]: { hair_damage: 34, dry_frizzy: 24, weak_brittle: 12, hair_fall: 12, lack_of_shine: 7, dandruff: 3, other: 8 },
  [BRC]: { hair_damage: 30, dry_frizzy: 38, weak_brittle: 10, hair_fall: 7, lack_of_shine: 8, dandruff: 2, other: 5 },
  [RHS]: { hair_fall: 64, hair_damage: 8, weak_brittle: 10, dandruff: 6, dry_frizzy: 5, lack_of_shine: 2, other: 5 },
  [ADS]: { dandruff: 72, hair_fall: 10, hair_damage: 4, dry_frizzy: 5, other: 9 },
  [BRM]: { hair_damage: 36, dry_frizzy: 30, weak_brittle: 12, lack_of_shine: 10, hair_fall: 5, other: 7 },
};
const D2C_MIX: Record<P, number> = { [BRS]: 38, [BRM]: 20, [RHS]: 22, [BRC]: 12, [ADS]: 8 };

function intensity(t: number) {
  const days = (t - START) / DAY;
  const d2c = 2.6 + days * 0.006; // slow organic growth
  const ramp = (start: number, rate: number, rampDays = 21) =>
    t < start ? 0 : rate * Math.min(1, (t - start) / DAY / rampDays);
  return { d2c, zep: ramp(QC_START, 2.0), blp: ramp(QC_START, 1.2), ins: ramp(INSTAKIT_START, 1.4, 7) };
}

/* ---------- types of generated rows ---------- */
export type GenCustomer = { id: string; anonymous_id: string; data_source: "synthetic"; created_at: string; age_confirmed_at: string };
export type Dataset = ReturnType<typeof generateDataset>;

const iso = (t: number) => new Date(t).toISOString();

export function generateDataset(seed = SEED) {
  const rng = new Rng(seed);
  const customers: GenCustomer[] = [];
  const contacts: Record<string, unknown>[] = [];
  const scans: Record<string, unknown>[] = [];
  const profiles: Record<string, unknown>[] = [];
  const routines: Record<string, unknown>[] = [];
  const events: Record<string, unknown>[] = [];
  const feedback: Record<string, unknown>[] = [];
  const consents: Record<string, unknown>[] = [];
  const assignments: Record<string, unknown>[] = [];
  const messages: Record<string, unknown>[] = [];
  const groundTruth = new Map<string, { themes: Theme[]; sentimentHint: "positive" | "negative" | "mixed" | "neutral" }>();

  // Sample first-scan dates proportional to intensity (inverse-CDF over days).
  const days: { t: number; w: number }[] = [];
  for (let t = START; t <= AS_OF; t += DAY) {
    const i = intensity(t);
    days.push({ t, w: i.d2c + i.zep + i.blp + i.ins });
  }
  const totalW = days.reduce((a, d) => a + d.w, 0);
  const sampleDay = () => {
    let r = rng.next() * totalW;
    for (const d of days) {
      r -= d.w;
      if (r <= 0) return d.t;
    }
    return days[days.length - 1].t;
  };

  const ev = (customer_id: string, scan_id: string | null, event_type: string, t: number, extra: Record<string, unknown> = {}) =>
    events.push({ customer_id, scan_id, event_type, occurred_at: iso(t), event_props: {}, experiment_id: null, variant: null, ...extra });

  for (let n = 0; n < N_CUSTOMERS; n++) {
    const day = sampleDay();
    const t0 = Math.min(day + rng.int(8, 23) * 3_600_000 + rng.int(0, 59) * 60_000, AS_OF);
    const i = intensity(day);
    const channel = rng.weighted({ d2c: i.d2c, zep: i.zep, blp: i.blp, ins: i.ins });
    let campaign: CampaignId;
    if (channel === "d2c") {
      const p = rng.weighted(D2C_MIX);
      campaign = (`d2c-${{ [BRS]: "brs", [BRC]: "brc", [RHS]: "rhs", [ADS]: "ads", [BRM]: "brm" }[p]}`) as CampaignId;
    } else if (channel === "zep") campaign = rng.weighted({ "zep-brs": 68, "zep-brc": 32 }) as CampaignId;
    else if (channel === "blp") campaign = (day >= DUO_START
      ? rng.weighted({ "blp-brs": 52, "blp-brc": 24, "blp-duo-brs": 12, "blp-duo-brc": 12 })
      : rng.weighted({ "blp-brs": 66, "blp-brc": 34 })) as CampaignId;
    else campaign = rng.weighted({ "ins-brs": 72, "ins-brc": 28 }) as CampaignId;

    const product = CAMPAIGN[campaign].product_id as P;
    const campaignChannel = CAMPAIGN[campaign].channel;
    const customerId = rng.uuid();
    customers.push({ id: customerId, anonymous_id: `syn-${rng.uuid()}`, data_source: "synthetic", created_at: iso(t0), age_confirmed_at: iso(t0) });

    const firstScanId = rng.uuid();
    scans.push({ id: firstScanId, customer_id: customerId, product_id: product, campaign_id: campaign, scanned_at: iso(t0), data_source: "synthetic" });
    ev(customerId, firstScanId, "journey_started", t0);
    consents.push({ id: rng.uuid(), customer_id: customerId, consent_type: "personalisation", consent_status: "granted",
      consent_text_version: CURRENT_CONSENT.personalisation, consent_timestamp: iso(t0), withdrawal_timestamp: null, data_source: "synthetic" });

    // 8% abandon right after starting.
    if (rng.chance(0.08)) continue;

    // ---------- profile ----------
    const profiled = rng.chance(0.86);
    let concern: Concern | null = null;
    if (profiled) {
      concern = rng.weighted(CONCERN_BY_PRODUCT[product]);
      const secondary = rng.chance(0.45) ? rng.weighted(CONCERN_BY_PRODUCT[product]) : null;
      const pin = rng.chance(0.42) ? `${rng.weighted(PIN_PREFIX)}${String(rng.int(0, 999)).padStart(3, "0")}` : null;
      profiles.push({
        customer_id: customerId,
        primary_concern: concern,
        secondary_concern: secondary && secondary !== concern ? secondary : null,
        pin_code: pin,
        updated_at: iso(t0 + 60_000),
      });
      ev(customerId, firstScanId, "profile_completed", t0 + 60_000);
    }

    // ---------- additional scans (bought-together packs, later purchases) ----------
    const owned: { product: P; scanId: string; t: number; campaign: CampaignId }[] = [{ product, scanId: firstScanId, t: t0, campaign }];
    const addScan = (p: P, c: CampaignId, t: number) => {
      if (t > AS_OF) return;
      const id = rng.uuid();
      scans.push({ id, customer_id: customerId, product_id: p, campaign_id: c, scanned_at: iso(t), data_source: "synthetic" });
      ev(customerId, id, "journey_started", t);
      owned.push({ product: p, scanId: id, t, campaign: c });
    };
    if (campaign === "blp-duo-brc" && rng.chance(0.62)) addScan(BRS, "blp-duo-brs", t0 + rng.int(0, 3) * DAY);
    if (campaign === "blp-duo-brs" && rng.chance(0.55)) addScan(BRC, "blp-duo-brc", t0 + rng.int(0, 3) * DAY);
    if ((campaign === "zep-brs" || campaign === "blp-brs") && rng.chance(0.08)) addScan(BRC, campaign === "zep-brs" ? "zep-brc" : "blp-brc", t0 + rng.int(0, 2) * DAY);
    if (campaign === "d2c-brs" && rng.chance(0.22)) addScan(BRC, "d2c-brc", t0 + rng.int(0, 2) * DAY);
    if (campaign === "d2c-brs" && rng.chance(0.12)) addScan(BRM, "d2c-brm", t0 + rng.int(0, 20) * DAY);
    if (campaign === "d2c-brc" && rng.chance(0.4)) addScan(BRS, "d2c-brs", t0 + rng.int(0, 2) * DAY);

    // ---------- routine + in-product experiment ----------
    const ownsCond = () => owned.some((o) => o.product === BRC);
    for (const o of [...owned]) {
      if (!rng.chance(0.93)) continue;
      ev(customerId, o.scanId, "product_confirmed", o.t + 90_000);
      const ownedIds = owned.filter((x) => x.t <= o.t).map((x) => x.product);
      let variant: "control" | "test" | null = null;
      // Experiment: Bond Repair Shampoo scanned, no conditioner owned, on/after start.
      const inBundle = "bundle" in CAMPAIGN[o.campaign];
      if (o.product === BRS && !ownedIds.includes(BRC) && !inBundle && o.t >= EXPERIMENT_START) {
        variant = bucket(`${customerId}:${EXPERIMENT_IDS.conditionerEducation}`) < 50 ? "test" : "control";
        ev(customerId, o.scanId, "experiment_exposure", o.t + 100_000, { experiment_id: EXPERIMENT_IDS.conditionerEducation, variant });
      }
      const routine = buildRoutine({
        productId: o.product, concern, ownedProductIds: ownedIds, conditionerEducationVariant: variant,
      });
      routines.push({ id: rng.uuid(), customer_id: customerId, product_id: o.product, scan_id: o.scanId, routine_content: routine,
        content_version: 1, experiment_id: variant ? EXPERIMENT_IDS.conditionerEducation : null, variant, created_at: iso(o.t + 120_000) });
      ev(customerId, o.scanId, "routine_viewed", o.t + 120_000, variant ? { experiment_id: EXPERIMENT_IDS.conditionerEducation, variant } : {});
      if (rng.chance(0.36)) ev(customerId, o.scanId, "routine_step_expanded", o.t + 150_000);
      if (rng.chance(0.27)) ev(customerId, o.scanId, "education_viewed", o.t + 170_000);
      if (rng.chance(0.09)) ev(customerId, o.scanId, "product_link_clicked", o.t + 200_000);
      if (routine.conditionerStep === "suggested") {
        const pView = variant === "test" ? 0.41 : 0.18;
        const viewed = rng.chance(pView);
        if (viewed) ev(customerId, o.scanId, "conditioner_info_viewed", o.t + 180_000, variant ? { experiment_id: EXPERIMENT_IDS.conditionerEducation, variant } : {});
        // Later conditioner co-registration (a QR scan of a conditioner within ~6 weeks). True effect is modest.
        const pLater = variant === "test" ? 0.11 : variant === "control" ? 0.07 : 0.07;
        if (!ownsCond() && rng.chance(pLater + (viewed ? 0.03 : 0))) {
          const c = (CAMPAIGN[o.campaign].channel === "zepkit" ? "zep-brc" : CAMPAIGN[o.campaign].channel === "blipto" ? "blp-brc"
            : CAMPAIGN[o.campaign].channel === "instakit" ? "ins-brc" : "d2c-brc") as CampaignId;
          addScan(BRC, c, o.t + rng.int(7, 42) * DAY);
        }
      }
    }

    // ---------- message consents (unbundled, unticked by default) ----------
    const isQc = campaignChannel !== "goat_website";
    const consentT = t0 + 240_000;
    const followUp = rng.chance(isQc ? 0.41 : 0.5);
    const fuWithdrawn = followUp && rng.chance(0.04) ? Math.min(consentT + rng.int(3, 40) * DAY, AS_OF) : null;
    consents.push({ id: rng.uuid(), customer_id: customerId, consent_type: "follow_up_reminders", consent_status: followUp ? "granted" : "declined",
      consent_text_version: CURRENT_CONSENT.follow_up_reminders, consent_timestamp: iso(consentT),
      withdrawal_timestamp: fuWithdrawn ? iso(fuWithdrawn) : null, withdrawal_method: fuWithdrawn ? "self_service" : null, data_source: "synthetic" });
    // Marketing reminders are offered from Day 0 of the quick-commerce launch (holdout start).
    let marketing = false;
    let mkWithdrawn: number | null = null;
    let mkConsentId: string | null = null;
    if (t0 >= QC_START) {
      marketing = rng.chance(isQc ? 0.3 : 0.24);
      mkConsentId = rng.uuid();
      consents.push({ id: mkConsentId, customer_id: customerId, consent_type: "marketing_reminders", consent_status: marketing ? "granted" : "declined",
        consent_text_version: CURRENT_CONSENT.marketing_reminders, consent_timestamp: iso(consentT),
        withdrawal_timestamp: null, withdrawal_method: null, data_source: "synthetic" });
    }
    const viaWa = rng.chance(0.62);
    if (followUp || marketing) {
      const num = String(n).padStart(4, "0");
      contacts.push({ customer_id: customerId, email: viaWa ? null : `customer${num}@example.com`,
        phone: viaWa ? `+91 90000 0${num}` : null, preferred_channel: viaWa ? "whatsapp" : "email", created_at: iso(consentT) });
    }
    if (followUp) {
      const due = t0 + 21 * DAY;
      const sent = due <= AS_OF && !(fuWithdrawn && fuWithdrawn < due);
      messages.push({ id: rng.uuid(), kind: "feedback_check_in", customer_id: customerId, assignment_id: null, arm: null, scan_id: firstScanId,
        sequence: 1, due_at: iso(due), status: sent ? "delivered" : due <= AS_OF ? "cancelled" : "scheduled",
        status_reason: !sent && due <= AS_OF ? "consent withdrawn" : null, channel: viaWa ? "whatsapp" : "email", provider: sent ? "simulated" : null,
        sent_at: sent ? iso(due) : null, delivered_at: sent ? iso(due + 60_000) : null, link_token: `syn-${rng.uuid()}`,
        first_clicked_at: null, click_count: 0, data_source: "synthetic", created_at: iso(consentT) });
    }
    // ---------- reminder holdout: randomise every marketing opt-in 50/50 ----------
    if (marketing) {
      const assignmentId = rng.uuid();
      const b = bucket(`${customerId}:${REMINDER_PROGRAMME_ID}`);
      const arm = b < 50 ? "reminder" : "holdout";
      // ~6% withdraw marketing consent later (some via the reminder's one-tap link).
      let withdrawnVia: "self_service" | "reminder_link" | null = null;
      if (rng.chance(0.06)) {
        mkWithdrawn = Math.min(consentT + rng.int(2, 50) * DAY, AS_OF);
        withdrawnVia = arm === "reminder" && mkWithdrawn > t0 + REMINDER_OFFSETS_DAYS[0] * DAY && rng.chance(0.7) ? "reminder_link" : "self_service";
        const rec = consents.find((x) => x.id === mkConsentId)!;
        rec.withdrawal_timestamp = iso(mkWithdrawn);
        rec.withdrawal_method = withdrawnVia;
      }
      assignments.push({ id: assignmentId, programme_id: REMINDER_PROGRAMME_ID, customer_id: customerId, scan_id: firstScanId, product_id: product,
        campaign_id: campaign, arm, bucket: b, assignment_method: "fnv1a_bucket_v1", assigned_at: iso(consentT + 1000),
        schedule_offsets_days: REMINDER_OFFSETS_DAYS, withdrawn_at: mkWithdrawn ? iso(mkWithdrawn) : null, data_source: "synthetic" });
      if (arm === "reminder") {
        REMINDER_OFFSETS_DAYS.forEach((off, k) => {
          const due = t0 + off * DAY + rng.int(9, 11) * 3_600_000;
          const cancelled = mkWithdrawn != null && mkWithdrawn < due;
          const delivered = !cancelled && due <= AS_OF && rng.chance(0.96);
          const failed = !cancelled && due <= AS_OF && !delivered;
          const clicked = delivered && rng.chance(0.21);
          const clickT = clicked ? Math.min(due + rng.int(5, 600) * 60_000, AS_OF) : null;
          messages.push({ id: rng.uuid(), kind: "reorder_reminder", customer_id: customerId, assignment_id: assignmentId, arm: "reminder",
            scan_id: firstScanId, sequence: k + 1, due_at: iso(due),
            status: cancelled ? "cancelled" : delivered ? "delivered" : failed ? "failed" : "scheduled",
            status_reason: cancelled ? "consent withdrawn" : failed ? "simulated delivery failure" : null,
            channel: viaWa ? "whatsapp" : "email", provider: delivered || failed ? "simulated" : null,
            sent_at: delivered || failed ? iso(due) : null, delivered_at: delivered ? iso(due + 90_000) : null,
            link_token: `syn-${rng.uuid()}`, first_clicked_at: clickT ? iso(clickT) : null,
            click_count: clicked ? (rng.chance(0.2) ? 2 : 1) : 0, data_source: "synthetic", created_at: iso(consentT + 2000) });
        });
      }
    }

    // ---------- feedback ----------
    const respondP = followUp ? 0.74 : 0.08; // revisit without reminder is rare
    for (const o of owned) {
      if (o !== owned[0] && !rng.chance(0.35)) continue; // usually only the primary product gets feedback
      if (!rng.chance(respondP)) continue;
      const ft = o.t + rng.int(16, 38) * DAY + rng.int(0, 600) * 60_000;
      if (ft > AS_OF) continue;
      if (fuWithdrawn && ft > fuWithdrawn && followUp && rng.chance(0.8)) continue;
      const f = makeFeedback(rng, {
        product: o.product, concern, channel: CAMPAIGN[o.campaign].channel, t: ft, scanT: o.t,
        ownsCondAlso: owned.some((x) => x.product === BRC) && o.product !== BRC,
      });
      const id = rng.uuid();
      feedback.push({ id, customer_id: customerId, product_id: o.product, scan_id: o.scanId, ...f.row, submitted_at: iso(ft), data_source: "synthetic" });
      groundTruth.set(id, { themes: f.themes, sentimentHint: f.sentimentHint });
      ev(customerId, o.scanId, "feedback_started", ft - 120_000);
      ev(customerId, o.scanId, "feedback_submitted", ft);
    }
  }

  return { customers, contacts, scans, profiles, routines, events, feedback, consents, assignments, messages, shipments: makeShipments(rng, scans), groundTruth };
}

/**
 * Level-0 exposure: QR-tagged units shipped per campaign per month. Synthetic warehouse figures, sized so
 * unique first scans are ~4-9% of units (an assumption; real scan rates are unknown until launch).
 */
function makeShipments(rng: Rng, scans: Record<string, unknown>[]) {
  const firstScans = new Map<string, number>();
  const seen = new Set<string>();
  for (const s of scans) {
    const key = `${s.customer_id}:${s.product_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const k = `${s.campaign_id}|${String(s.scanned_at).slice(0, 7)}`;
    firstScans.set(k, (firstScans.get(k) ?? 0) + 1);
  }
  const rows: Record<string, unknown>[] = [];
  for (const c of CAMPAIGNS) {
    const start = Date.parse(`${c.started_on}T00:00:00Z`);
    for (let t = start; t <= AS_OF; t = Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth() + 1, 1)) {
      const month = new Date(t).toISOString().slice(0, 7);
      const n = firstScans.get(`${c.id}|${month}`) ?? 0;
      const rate = c.channel === "goat_website" ? 0.045 + rng.next() * 0.03 : 0.055 + rng.next() * 0.035;
      const units = Math.max(120, Math.round(n / rate / 10) * 10);
      rows.push({ id: rng.uuid(), campaign_id: c.id, shipped_on: `${month}-0${rng.int(1, 5)}`, units, source: "warehouse_manual",
        note: "SYNTHETIC — illustrative warehouse dispatch", entered_by: "seed", data_source: "synthetic", entered_at: iso(t) });
    }
  }
  return rows;
}

/* ---------- feedback model ---------- */
const BASE: Record<P, number> = { [BRS]: 4.3, [BRC]: 4.2, [RHS]: 3.85, [ADS]: 3.3, [BRM]: 4.45 };
const BOND: P[] = [BRS, BRC, BRM];

function makeFeedback(
  rng: Rng,
  c: { product: P; concern: Concern | null; channel: string; t: number; scanT: number; ownsCondAlso: boolean },
) {
  const { product: p, concern } = c;
  let latent = BASE[p];
  if (p === BRS && concern === "dry_frizzy") latent -= 0.6;
  if (BOND.includes(p) && (concern === "hair_damage" || concern === "weak_brittle")) latent += 0.2;
  if (p === BRC && concern === "dry_frizzy") latent += 0.1;
  if (c.channel === "instakit") latent -= 0.1;
  const weeks = (c.t - c.scanT) / DAY / 7;
  const usage_duration = rng.chance(0.08) ? null : weeks < 1.2 ? "under_1_week" : weeks < 2.6 ? "1_2_weeks" : weeks < 4.6 ? "3_4_weeks" : "over_4_weeks";
  if (p === RHS && (usage_duration === "under_1_week" || usage_duration === "1_2_weeks")) latent -= 0.35;
  const leak = p === BRC && c.t >= LEAK_BATCH && rng.chance(0.4);
  if (leak) latent -= 0.5;
  latent += rng.normal(0, 0.8);

  // ---- negative themes ----
  const negW: Partial<Record<Theme, number>> = {
    frizz_expectations: p === BRS && concern === "dry_frizzy" ? 3.2 : p === BRC && concern === "dry_frizzy" ? 0.5 : 0.1,
    conditioner_routine: p === BRC || p === BRM || c.ownsCondAlso ? 1.6 : 0.05,
    usage_confusion: p === BRM ? 1.2 : p === ADS ? 1.0 : 0.35,
    fragrance: p === RHS ? 2.0 : 0.35,
    packaging: p === BRM ? 0.6 : 0.3,
    price_value: c.channel === "instakit" ? 2.2 : c.channel !== "goat_website" ? 1.4 : p === ADS ? 1.2 : 0.7,
    texture_lather: p === BRS ? 0.8 : 0.2,
    expectation_gap: latent < 3.5 ? 1.2 : 0.2,
    hair_fall_expectations: p === RHS && latent < 3.8 ? 2.6 : 0,
    dandruff_efficacy: p === ADS && latent < 3.6 ? 3 : 0,
    availability_delivery: c.channel !== "goat_website" ? 0.6 : 0.3,
    scalp_irritation: p === RHS || p === ADS ? 0.14 : 0.03,
    softness_feel: latent < 2.8 ? 0.8 : 0,
  };
  const neg: Theme[] = [];
  if (leak) neg.push("packaging");
  const nNeg = latent < 3 ? rng.int(1, 2) : latent < 4 ? (rng.chance(0.6) ? 1 : 0) : rng.chance(0.3) ? 1 : 0;
  while (neg.length < nNeg + (leak ? 1 : 0) && neg.length < 3) {
    const th = rng.weighted(negW);
    if (!neg.includes(th)) neg.push(th);
    else break;
  }
  const confused = neg.includes("conditioner_routine") || neg.includes("usage_confusion");
  if (confused) latent -= 0.35;
  const score = Math.max(1, Math.min(5, Math.round(latent)));

  // ---- positive themes ----
  const posW: Partial<Record<Theme, number>> = {
    perceived_repair: BOND.includes(p) && (concern === "hair_damage" || concern === "weak_brittle") && latent > 3.8 ? 3 : BOND.includes(p) ? 1 : 0.05,
    softness_feel: p === BRC || p === BRM ? 2.5 : p === BRS ? 1.5 : 0.5,
    frizz_expectations: (p === BRC || p === BRM) && concern === "dry_frizzy" && latent > 3.8 ? 2 : 0,
    hair_fall_expectations: p === RHS && latent > 4 ? 2 : 0,
    dandruff_efficacy: p === ADS && latent > 3.8 ? 2.5 : 0,
    fragrance: p === RHS ? 1.3 : p === BRS || p === BRM ? 1 : 0.6,
    texture_lather: p === BRS ? 0.5 : 0.2,
    packaging: 0.3,
    price_value: latent > 4.3 ? 0.4 : 0,
  };
  const pos: Theme[] = [];
  const nPos = latent > 4 ? rng.int(1, 2) : latent > 3 ? (rng.chance(0.55) ? 1 : 0) : rng.chance(0.1) ? 1 : 0;
  for (let k = 0; k < nPos; k++) {
    const th = rng.weighted(posW);
    if (!pos.includes(th) && !neg.includes(th)) pos.push(th);
  }

  const posText = pos.length && rng.chance(0.74)
    ? [...pos.map((th) => rng.pick(POSITIVE[th] ?? [""])), rng.pick(FILLER)].filter(Boolean).join(" ") : null;
  const negText = neg.length && rng.chance(0.8)
    ? [...neg.map((th) => rng.pick(NEGATIVE[th] ?? [""])), rng.chance(0.3) ? rng.pick(FILLER) : ""].filter(Boolean).join(" ") : null;
  const themes: Theme[] = [...(posText ? pos : []), ...(negText ? neg : [])];

  const ease = confused ? rng.weighted({ okay: 50, difficult: 35, easy: 15 }) : rng.weighted({ very_easy: 34, easy: 46, okay: 15, difficult: 5 });
  const improvement =
    usage_duration === "under_1_week" && rng.chance(0.5) ? "too_early"
    : latent > 4.3 ? "noticeable" : latent > 3.5 ? rng.weighted({ slight: 70, noticeable: 30 })
    : latent > 2.6 ? rng.weighted({ none_yet: 60, slight: 25, too_early: 15 }) : rng.weighted({ worse: 45, none_yet: 55 });
  const intentLatent = latent + rng.normal(0, 0.4) - (neg.includes("price_value") ? 0.5 : 0);
  const repurchase_intent = rng.chance(0.05) ? null
    : intentLatent > 4.5 ? "definitely" : intentLatent > 3.8 ? "probably" : intentLatent > 3 ? "not_sure" : intentLatent > 2.2 ? "probably_not" : "definitely_not";

  const LIKE: Partial<Record<Theme, string>> = { perceived_repair: "results", softness_feel: "how_hair_feels", fragrance: "fragrance",
    texture_lather: "lather", packaging: "packaging", price_value: "value", frizz_expectations: "results",
    hair_fall_expectations: "results", dandruff_efficacy: "results" };
  const IMPROVE: Partial<Record<Theme, string>> = { fragrance: "fragrance", price_value: "price", packaging: "packaging",
    conditioner_routine: "instructions", usage_confusion: "instructions", expectation_gap: "results_speed",
    hair_fall_expectations: "results_speed", dandruff_efficacy: "results_speed", frizz_expectations: "results_speed",
    texture_lather: "texture", availability_delivery: "availability" };
  const liked = [...new Set(pos.map((th) => LIKE[th]).filter(Boolean) as string[])];
  if (ease === "very_easy" && rng.chance(0.4)) liked.push("routine_simplicity");
  if (score >= 4 && !liked.length) liked.push("how_hair_feels");
  const improve = [...new Set(neg.map((th) => IMPROVE[th]).filter(Boolean) as string[])];

  const sentimentHint = posText && negText ? "mixed" : negText ? "negative" : posText ? "positive" : "neutral";
  return {
    themes,
    sentimentHint: sentimentHint as "positive" | "negative" | "mixed" | "neutral",
    row: {
      satisfaction_score: rng.chance(0.05) ? null : score,
      perceived_improvement: rng.chance(0.06) ? null : improvement,
      ease_of_use: rng.chance(0.06) ? null : ease,
      usage_duration,
      liked_most: liked,
      improvement_areas: improve,
      positive_feedback: posText,
      improvement_feedback: negText,
      repurchase_intent,
    },
  };
}
