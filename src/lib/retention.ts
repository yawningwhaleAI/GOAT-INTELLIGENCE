/**
 * Retention job driven by the editable retention_policies table. `dryRun` counts what would change;
 * `run` applies it. Each category has one well-defined rule; inactive policies are skipped.
 * Synthetic demo records are included (they are data like any other); nothing is ever moved, only
 * deleted or anonymised.
 */
import type { Db } from "@/lib/db";

export type Policy = { data_category: string; retention_days: number; measured_from: string; action: string; active: boolean };

/** For each category: a count query and an apply statement, both parameterised by $1 = days. */
const RULES: Record<string, { count: string; apply: string; describe: string }> = {
  contact_details: {
    describe: "Contact details of customers with no active message consent, N days after their last withdrawal",
    count: `select count(*)::int as n from customer_contacts c where not exists (
              select 1 from consent_records r where r.customer_id = c.customer_id and r.consent_type in ('follow_up_reminders','marketing_reminders')
                and r.consent_status = 'granted' and r.withdrawal_timestamp is null)
            and coalesce((select max(withdrawal_timestamp) from consent_records r where r.customer_id = c.customer_id), c.created_at) < now() - make_interval(days => $1)`,
    apply: `delete from customer_contacts c where not exists (
              select 1 from consent_records r where r.customer_id = c.customer_id and r.consent_type in ('follow_up_reminders','marketing_reminders')
                and r.consent_status = 'granted' and r.withdrawal_timestamp is null)
            and coalesce((select max(withdrawal_timestamp) from consent_records r where r.customer_id = c.customer_id), c.created_at) < now() - make_interval(days => $1)`,
  },
  free_text_feedback: {
    describe: "Written comments older than N days are removed; ratings and themes are kept (anonymised)",
    count: `select count(*)::int as n from feedback where submitted_at < now() - make_interval(days => $1) and (positive_feedback is not null or improvement_feedback is not null)`,
    apply: `update feedback set positive_feedback = null, improvement_feedback = null
             where submitted_at < now() - make_interval(days => $1) and (positive_feedback is not null or improvement_feedback is not null)`,
  },
  journey_records: {
    describe: "Customers (and everything linked) with no activity for N days",
    count: `select count(*)::int as n from customers c where greatest(c.created_at,
              coalesce((select max(scanned_at) from qr_scans s where s.customer_id = c.id), c.created_at),
              coalesce((select max(submitted_at) from feedback f where f.customer_id = c.id), c.created_at),
              coalesce((select max(occurred_at) from engagement_events e where e.customer_id = c.id), c.created_at)) < now() - make_interval(days => $1)`,
    apply: `delete from customers c where greatest(c.created_at,
              coalesce((select max(scanned_at) from qr_scans s where s.customer_id = c.id), c.created_at),
              coalesce((select max(submitted_at) from feedback f where f.customer_id = c.id), c.created_at),
              coalesce((select max(occurred_at) from engagement_events e where e.customer_id = c.id), c.created_at)) < now() - make_interval(days => $1)`,
  },
  engagement_events: {
    describe: "Usage events older than N days",
    count: `select count(*)::int as n from engagement_events where occurred_at < now() - make_interval(days => $1)`,
    apply: `delete from engagement_events where occurred_at < now() - make_interval(days => $1)`,
  },
  reminder_messages: {
    describe: "Delivery records of finished messages older than N days",
    count: `select count(*)::int as n from reminder_messages where status <> 'scheduled' and created_at < now() - make_interval(days => $1)`,
    apply: `delete from reminder_messages where status <> 'scheduled' and created_at < now() - make_interval(days => $1)`,
  },
  access_logs: {
    describe: "Staff access logs older than N days",
    count: `select count(*)::int as n from access_logs where occurred_at < now() - make_interval(days => $1)`,
    apply: `delete from access_logs where occurred_at < now() - make_interval(days => $1)`,
  },
};

export const describeRule = (category: string) => RULES[category]?.describe ?? category;

export async function retentionDryRun(db: Db) {
  const policies = await db.query<Policy>("select * from retention_policies order by data_category");
  const out: { category: string; days: number; active: boolean; affected: number }[] = [];
  for (const p of policies) {
    const r = RULES[p.data_category];
    if (!r) continue;
    const [{ n }] = await db.query<{ n: number }>(r.count, [p.retention_days]);
    out.push({ category: p.data_category, days: p.retention_days, active: p.active, affected: n });
  }
  return out;
}

export async function retentionRun(db: Db) {
  const before = await retentionDryRun(db);
  await db.tx(async (t) => {
    for (const b of before) if (b.active && b.affected > 0) await t.query(RULES[b.category].apply, [b.days]);
  });
  return before.filter((b) => b.active);
}
