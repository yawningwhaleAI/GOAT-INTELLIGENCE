/**
 * Customer identity for the QR journey: a random anonymous id in an HttpOnly cookie.
 * No name, no login. A customer row is created only after they confirm they are 18+ and agree to the
 * personalisation notice. Under-18s and people who decline get plain instructions with nothing stored.
 */
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { messageByToken } from "@/lib/reminders";

export const CUSTOMER_COOKIE = "goat_aid";

export async function currentAnonymousId(): Promise<string | null> {
  return (await cookies()).get(CUSTOMER_COOKIE)?.value ?? null;
}

export async function currentCustomer(): Promise<{ id: string; anonymous_id: string; data_source: string; created_at: string } | null> {
  const aid = await currentAnonymousId();
  if (!aid) return null;
  const db = await getDb();
  const [row] = await db.query<{ id: string; anonymous_id: string; data_source: string; created_at: string }>(
    "select id, anonymous_id, data_source, created_at from customers where anonymous_id = $1",
    [aid],
  );
  return row ?? null;
}

/** Records made through the app in demo mode are labelled demo_entry, never 'live'. */
export const entrySource = () => (process.env.DATABASE_URL && process.env.DATA_MODE === "live" ? "live" : "demo_entry");

export async function ensureCustomer() {
  const existing = await currentCustomer();
  if (existing) return existing;
  const aid = crypto.randomUUID();
  const db = await getDb();
  const [row] = await db.query<{ id: string; anonymous_id: string; data_source: string; created_at: string }>(
    "insert into customers (anonymous_id, data_source, age_confirmed_at) values ($1, $2, now()) returning id, anonymous_id, data_source, created_at",
    [aid, entrySource()],
  );
  (await cookies()).set(CUSTOMER_COOKIE, aid, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86400,
  });
  return row;
}

export async function forgetCustomerCookie() {
  (await cookies()).delete(CUSTOMER_COOKIE);
}

/** Returns the scan only if it belongs to the current device's customer. */
export async function ownedScan(scanId: string) {
  const c = await currentCustomer();
  if (!c || !/^[0-9a-f-]{36}$/i.test(scanId)) return null;
  const db = await getDb();
  const [s] = await db.query<{ id: string; product_id: string; campaign_id: string | null; scanned_at: string; customer_id: string }>(
    "select id, product_id, campaign_id, scanned_at, customer_id from qr_scans where id = $1 and customer_id = $2",
    [scanId, c.id],
  );
  return s ?? null;
}

/** A scan the person may give feedback on: owned by this device's cookie, or named by a valid check-in token. */
export async function feedbackScan(scanId: string, token: string | null) {
  const owned = await ownedScan(scanId);
  if (owned) return owned;
  if (!token) return null;
  const db = await getDb();
  const m = await messageByToken(db, token);
  if (!m || m.kind !== "feedback_check_in" || m.scan_id !== scanId) return null;
  const [s] = await db.query<{ id: string; product_id: string; campaign_id: string | null; scanned_at: string; customer_id: string }>(
    "select id, product_id, campaign_id, scanned_at, customer_id from qr_scans where id = $1", [scanId]);
  return s ?? null;
}

