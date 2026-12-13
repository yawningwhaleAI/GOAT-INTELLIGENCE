"use server";
/** Privacy operations (admin only). Contact lookups and erasures are written to the access log. */
import { getDb } from "@/lib/db";
import { assertPermission, audit } from "@/lib/auth/session";
import { eraseCustomer } from "@/lib/privacy-ops";
import { retentionDryRun, retentionRun } from "@/lib/retention";
import { back, int, optStr, str } from "@/lib/dashboard/form";

const PAGE = "/dashboard/privacy";
const UUID = /^[0-9a-f-]{36}$/i;
const guard = async () => { try { return await assertPermission("managePrivacy"); } catch (e) { back(PAGE, (e as Error).message, "err"); } };

/** Log a request received by email / grievance officer. The customer is matched by the contact they wrote from, or by their reference. */
export async function logRequest(f: FormData) {
  const s = (await guard())!;
  const type = str(f, "request_type"), channel = str(f, "channel"), contact = str(f, "contact").toLowerCase();
  if (!["deletion", "access"].includes(type) || !["email", "grievance_officer", "other"].includes(channel)) back(PAGE, "Choose request type and channel.", "err");
  if (contact.length < 5) back(PAGE, "Enter the reference from /my, or the email or phone number the request came from.", "err");
  const db = await getDb();
  const digits = contact.replace(/\D/g, "");
  const byRef = /^[0-9a-f]{8}$/i.test(contact);
  const matches = byRef
    ? await db.query<{ anonymous_id: string }>("select anonymous_id from customers where lower(left(anonymous_id, 8)) = $1", [contact])
    : await db.query<{ anonymous_id: string }>(
    `select c.anonymous_id from customer_contacts k join customers c on c.id = k.customer_id
      where lower(k.email) = $1 or (length($2) >= 10 and right(regexp_replace(coalesce(k.phone,''), '\\D', '', 'g'), 10) = right($2, 10))`, [contact, digits]);
  const ref = matches.length === 1 ? matches[0].anonymous_id : null;
  await db.query(
    `insert into data_subject_requests (customer_ref, request_type, status, channel, due_by, note)
     values ($1,$2,$3,$4,(now() + interval '30 days')::date,$5)`,
    [ref ?? "unmatched", type, ref ? "verifying" : "received", channel,
      ref ? "Matched by contact. Verify the requester controls this contact before executing." : `No unique match (${matches.length} found). Ask for the reference shown on /my, or note that no data is held.`]);
  await audit(s, "log_dsr", "data_subject_requests", { type, channel, matched: Boolean(ref) }); // the contact itself is not logged
  back(PAGE, ref ? "Request logged and matched to one customer. Verify, then execute." : `Request logged. ${matches.length ? "More than one" : "No"} customer matched that contact.`);
}

export async function executeRequest(f: FormData) {
  const s = (await guard())!;
  const id = str(f, "id");
  if (!UUID.test(id)) back(PAGE, "Invalid request.", "err");
  const db = await getDb();
  const [r] = await db.query<{ customer_ref: string; request_type: string; status: string }>("select customer_ref, request_type, status from data_subject_requests where id = $1", [id]);
  if (!r || r.status === "completed" || r.status === "rejected") back(PAGE, "Request is not open.", "err");
  const [c] = await db.query<{ id: string }>("select id from customers where anonymous_id = $1", [r.customer_ref]);
  if (r.request_type === "deletion") {
    const summary = c ? await eraseCustomer(db, c.id) : { customers: 0 };
    await db.query("update data_subject_requests set status = 'completed', completed_at = now(), handled_by = $2, erasure_summary = $3 where id = $1", [id, s.email, JSON.stringify(summary)]);
    await audit(s, "execute_erasure", id, summary);
    back(PAGE, c ? `Erased: ${Object.entries(summary).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(", ")}.` : "No data held for this reference; request closed.");
  }
  await db.query("update data_subject_requests set status = 'completed', completed_at = now(), handled_by = $2, note = coalesce(note,'') || ' Export prepared from /my export format.' where id = $1", [id, s.email]);
  await audit(s, "complete_access_request", id);
  back(PAGE, "Access request marked completed. Send the customer their export through a verified channel.");
}

export async function rejectRequest(f: FormData) {
  const s = (await guard())!;
  const id = str(f, "id"), note = str(f, "note");
  if (!UUID.test(id) || !note) back(PAGE, "Give a reason to reject.", "err");
  await (await getDb()).query("update data_subject_requests set status = 'rejected', completed_at = now(), handled_by = $2, note = $3 where id = $1 and status not in ('completed','rejected')", [id, s.email, note]);
  await audit(s, "reject_dsr", id);
  back(PAGE, "Request rejected with reason.");
}

export async function savePolicy(f: FormData) {
  const s = (await guard())!;
  const cat = str(f, "data_category"), days = int(f, "retention_days"), active = str(f, "active") === "on";
  if (!days || days < 1 || days > 3650) back(PAGE, "Retention must be 1–3650 days.", "err");
  const db = await getDb();
  const r = await db.query("update retention_policies set retention_days = $2, active = $3, note = coalesce($4, note), updated_by = $5, updated_at = now() where data_category = $1 returning 1",
    [cat, days, active, optStr(f, "note"), s.email]);
  if (!r.length) back(PAGE, "Unknown category.", "err");
  await audit(s, "update_retention_policy", cat, { days, active });
  back(PAGE, `Retention for ${cat.replace(/_/g, " ")} set to ${days} days${active ? "" : " (inactive)"}.`);
}

export async function runRetention(f: FormData) {
  const s = (await guard())!;
  const db = await getDb();
  if (str(f, "mode") === "dry") {
    const r = await retentionDryRun(db);
    back(PAGE, `Dry run: ${r.map((x) => `${x.category.replace(/_/g, " ")} ${x.affected}${x.active ? "" : " (inactive)"}`).join(" · ")}`);
  }
  const r = await retentionRun(db);
  await audit(s, "run_retention", "retention_policies", Object.fromEntries(r.map((x) => [x.category, x.affected])));
  back(PAGE, `Retention applied: ${r.map((x) => `${x.category.replace(/_/g, " ")} ${x.affected}`).join(" · ")}`);
}
