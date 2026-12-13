"use server";
/** Self-service privacy actions for the anonymous customer on this device. */
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { currentCustomer, forgetCustomerCookie } from "@/lib/customer";
import { withdrawConsent } from "@/lib/reminders";
import { eraseCustomer } from "@/lib/privacy-ops";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export async function withdrawMyConsent(type: "follow_up_reminders" | "marketing_reminders"): Promise<Result> {
  if (type !== "follow_up_reminders" && type !== "marketing_reminders") return { ok: false, error: "Unknown choice." };
  const c = await currentCustomer();
  if (!c) return { ok: false, error: "Nothing is stored for this device." };
  await withdrawConsent(await getDb(), c.id, type, "self_service");
  revalidatePath("/my");
  return { ok: true };
}

/**
 * Withdraws personalisation and erases everything. The request row keeps only the anonymous reference,
 * timestamps and per-table counts, so GOAT can show the request was honoured without keeping the data.
 */
export async function deleteMyData(): Promise<Result<{ reference: string }>> {
  const c = await currentCustomer();
  if (!c) return { ok: false, error: "Nothing is stored for this device." };
  const db = await getDb();
  const [req] = await db.query<{ id: string }>(
    `insert into data_subject_requests (customer_ref, request_type, status, channel, due_by, note)
     values ($1, 'deletion', 'in_progress', 'self_service', (now() + interval '30 days')::date, 'Self-service deletion from /my') returning id`,
    [c.anonymous_id],
  );
  const summary = await eraseCustomer(db, c.id);
  await db.query(
    `update data_subject_requests set status = 'completed', completed_at = now(), handled_by = 'self_service', erasure_summary = $2 where id = $1`,
    [req.id, JSON.stringify(summary)],
  );
  await forgetCustomerCookie();
  return { ok: true, reference: req.id.slice(0, 8).toUpperCase() };
}
