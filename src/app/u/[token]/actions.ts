"use server";
import { getDb } from "@/lib/db";
import { messageByToken, withdrawConsent } from "@/lib/reminders";

export async function stopByToken(token: string): Promise<{ ok: boolean }> {
  const db = await getDb();
  const m = await messageByToken(db, token);
  if (!m) return { ok: false };
  await withdrawConsent(db, m.customer_id, m.kind === "reorder_reminder" ? "marketing_reminders" : "follow_up_reminders", "reminder_link");
  return { ok: true };
}
