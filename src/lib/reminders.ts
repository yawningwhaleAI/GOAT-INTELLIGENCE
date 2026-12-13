/**
 * Reminder holdout service (server-only).
 *  - assignToHoldout: on an explicit marketing-reminder opt-in, randomise 50/50 (configurable) and record
 *    the arm, bucket, method, timestamp and the schedule in force. Only reminder-arm customers get messages;
 *    the schema makes a reorder reminder for a holdout assignment impossible.
 *  - withdrawMarketing: one-tap withdrawal; cancels every pending reorder reminder.
 *  - dispatchDue: sends due messages through a messaging provider. None is connected in this build, so due
 *    messages stay 'scheduled' with the reason recorded; nothing is ever marked sent without a provider.
 */
import crypto from "node:crypto";
import type { Db } from "@/lib/db";
import { bucket } from "@/lib/demo/rng";

export const PROGRAMME_ID = "reorder-reminders";
const DAY = 86_400_000;
export const token = () => crypto.randomBytes(18).toString("base64url");

export function messagingProvider(): { name: string } | null {
  // Intentionally not implemented: no WhatsApp/email provider is integrated. See README "Simulated vs integrated".
  return null;
}

export async function assignToHoldout(
  db: Db,
  a: { customerId: string; scanId: string | null; productId: string | null; campaignId: string | null; scannedAt: Date; dataSource: string; channel: "email" | "whatsapp" | null },
) {
  const [prog] = await db.query<{ id: string; status: string; reminder_arm_pct: number; schedule_offsets_days: number[] }>(
    "select id, status, reminder_arm_pct, schedule_offsets_days from reminder_programmes where id = $1", [PROGRAMME_ID]);
  if (!prog || prog.status !== "active") return { assigned: false as const, reason: "programme not active" };
  const [existing] = await db.query<{ id: string; arm: string }>(
    "select id, arm from reminder_assignments where programme_id = $1 and customer_id = $2", [prog.id, a.customerId]);
  if (existing) return { assigned: true as const, arm: existing.arm, assignmentId: existing.id, existing: true };

  const b = bucket(`${a.customerId}:${prog.id}`);
  const arm = b < prog.reminder_arm_pct ? "reminder" : "holdout";
  const [row] = await db.query<{ id: string; assigned_at: Date }>(
    `insert into reminder_assignments (programme_id, customer_id, scan_id, product_id, campaign_id, arm, bucket, assignment_method, schedule_offsets_days, data_source)
     values ($1,$2,$3,$4,$5,$6,$7,'fnv1a_bucket_v1',$8,$9) returning id, assigned_at`,
    [prog.id, a.customerId, a.scanId, a.productId, a.campaignId, arm, b, prog.schedule_offsets_days, a.dataSource],
  );
  if (arm === "reminder") {
    for (const [i, off] of prog.schedule_offsets_days.entries()) {
      await db.query(
        `insert into reminder_messages (kind, customer_id, assignment_id, arm, scan_id, sequence, due_at, channel, link_token, data_source)
         values ('reorder_reminder',$1,$2,'reminder',$3,$4,$5,$6,$7,$8)`,
        [a.customerId, row.id, a.scanId, i + 1, new Date(a.scannedAt.getTime() + off * DAY), a.channel, token(), a.dataSource],
      );
    }
  }
  return { assigned: true as const, arm, assignmentId: row.id, existing: false };
}

export async function scheduleFeedbackCheckIn(db: Db, a: { customerId: string; scanId: string | null; scannedAt: Date; channel: "email" | "whatsapp" | null; dataSource: string }) {
  const [has] = await db.query("select 1 from reminder_messages where customer_id = $1 and kind = 'feedback_check_in' and status = 'scheduled'", [a.customerId]);
  if (has) return;
  await db.query(
    `insert into reminder_messages (kind, customer_id, scan_id, due_at, channel, link_token, data_source) values ('feedback_check_in',$1,$2,$3,$4,$5,$6)`,
    [a.customerId, a.scanId, new Date(a.scannedAt.getTime() + 21 * DAY), a.channel, token(), a.dataSource],
  );
}

/** Withdraw a message consent. Cancels pending messages of that kind; records method and time. */
export async function withdrawConsent(db: Db, customerId: string, type: "follow_up_reminders" | "marketing_reminders", method: "self_service" | "reminder_link" | "staff_on_request") {
  await db.tx(async (t) => {
    await t.query(
      `update consent_records set withdrawal_timestamp = now(), withdrawal_method = $3
        where customer_id = $1 and consent_type = $2 and consent_status = 'granted' and withdrawal_timestamp is null`,
      [customerId, type, method],
    );
    const kind = type === "marketing_reminders" ? "reorder_reminder" : "feedback_check_in";
    await t.query(`update reminder_messages set status = 'cancelled', status_reason = 'consent withdrawn' where customer_id = $1 and kind = $2 and status = 'scheduled'`, [customerId, kind]);
    if (type === "marketing_reminders") {
      // The assignment is kept (intention-to-treat analysis); only the withdrawal time is recorded.
      await t.query(`update reminder_assignments set withdrawn_at = coalesce(withdrawn_at, now()) where customer_id = $1`, [customerId]);
    }
    const active = await t.query(
      `select 1 from consent_records where customer_id = $1 and consent_type in ('follow_up_reminders','marketing_reminders')
         and consent_status = 'granted' and withdrawal_timestamp is null`, [customerId]);
    if (!active.length) await t.query("delete from customer_contacts where customer_id = $1", [customerId]); // no purpose left
  });
}

export async function messageByToken(db: Db, tok: string) {
  if (!/^[\w-]{10,80}$/.test(tok)) return null;
  const [m] = await db.query<{ id: string; kind: string; customer_id: string; scan_id: string | null; status: string; product_id: string | null; listing_url: string | null }>(
    `select m.id, m.kind, m.customer_id, m.scan_id, m.status, s.product_id, q.listing_url
       from reminder_messages m left join qr_scans s on s.id = m.scan_id left join qr_campaigns q on q.id = s.campaign_id
      where m.link_token = $1`, [tok]);
  return m ?? null;
}

export async function recordClick(db: Db, messageId: string) {
  await db.query(`update reminder_messages set click_count = click_count + 1, first_clicked_at = coalesce(first_clicked_at, now()) where id = $1`, [messageId]);
}

/** Process due messages. Without a provider nothing is sent; the queue reports why. */
export async function dispatchDue(db: Db) {
  const due = await db.query<{ id: string; kind: string }>(
    "select id, kind from reminder_messages where status = 'scheduled' and due_at <= now() and data_source <> 'synthetic'");
  const provider = messagingProvider();
  if (!provider) {
    if (due.length) await db.query(
      `update reminder_messages set status_reason = 'not sent: no messaging provider configured' where status = 'scheduled' and due_at <= now() and data_source <> 'synthetic'`);
    return { due: due.length, sent: 0, provider: null as string | null };
  }
  return { due: due.length, sent: 0, provider: provider.name };
}
