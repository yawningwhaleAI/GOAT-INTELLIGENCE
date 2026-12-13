/**
 * Data-subject operations shared by the customer self-service page (/my) and the staff privacy console.
 *  - exportCustomer: everything stored against one anonymous customer, as JSON.
 *  - eraseCustomer: deletes the customer row; every child table cascades. Returns a count summary that
 *    is stored on the data_subject_requests row (counts only, no content), so the erasure is auditable.
 * Note: erasure removes a customer from the reminder holdout too. That is deliberate: the right to
 * erasure outranks intention-to-treat completeness. The readout counts these as missing, not as withdrawn.
 */
import type { Db } from "@/lib/db";

const CHILD_TABLES = [
  "customer_contacts", "qr_scans", "customer_profiles", "routines", "engagement_events", "feedback",
  "consent_records", "reminder_assignments", "reminder_messages",
] as const;

export async function exportCustomer(db: Db, customerId: string) {
  const one = async (sql: string) => db.query(sql, [customerId]);
  const [customer] = await one("select anonymous_id, created_at, age_confirmed_at, data_source from customers where id = $1");
  return {
    exported_at: new Date().toISOString(),
    note: "Everything GOAT Repair Intelligence stores against the anonymous identifier on this device.",
    customer,
    contact: (await one("select email, phone, preferred_channel, created_at from customer_contacts where customer_id = $1"))[0] ?? null,
    profile: (await one("select primary_concern, secondary_concern, pin_code, updated_at from customer_profiles where customer_id = $1"))[0] ?? null,
    scans: await one(`select s.scanned_at, s.product_id, s.campaign_id from qr_scans s where s.customer_id = $1 order by s.scanned_at`),
    routines: await one("select created_at, product_id, routine_content->>'concern' as concern from routines where customer_id = $1 order by created_at"),
    feedback: await one(`select submitted_at, product_id, satisfaction_score, perceived_improvement, ease_of_use, usage_duration, liked_most,
        improvement_areas, positive_feedback, improvement_feedback, repurchase_intent from feedback where customer_id = $1 order by submitted_at`),
    consents: await one(`select consent_type, consent_status, consent_text_version, consent_timestamp, withdrawal_timestamp, withdrawal_method
        from consent_records where customer_id = $1 order by consent_timestamp`),
    reminder_programme: await one("select programme_id, arm, assigned_at, withdrawn_at from reminder_assignments where customer_id = $1"),
    messages: await one(`select kind, due_at, status, sent_at, delivered_at, first_clicked_at from reminder_messages where customer_id = $1 order by due_at`),
    usage_events: await one("select event_type, occurred_at from engagement_events where customer_id = $1 order by occurred_at"),
  };
}

export async function eraseCustomer(db: Db, customerId: string): Promise<Record<string, number>> {
  return db.tx(async (t) => {
    const summary: Record<string, number> = {};
    for (const table of CHILD_TABLES) {
      const [r] = await t.query<{ n: number }>(`select count(*)::int as n from ${table} where customer_id = $1`, [customerId]);
      summary[table] = r?.n ?? 0;
    }
    const deleted = await t.query("delete from customers where id = $1 returning id", [customerId]);
    summary.customers = deleted.length;
    return summary;
  });
}
