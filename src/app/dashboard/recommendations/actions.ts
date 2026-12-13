"use server";
import { getDb } from "@/lib/db";
import { assertPermission, audit } from "@/lib/auth/session";
import { RECO_AREAS, RECO_STATUSES } from "@/lib/domain";
import { back, optStr, str } from "@/lib/dashboard/form";

const PAGE = "/dashboard/recommendations";
const UUID = /^[0-9a-f-]{36}$/i;
const guard = async () => { try { return await assertPermission("manageWork"); } catch (e) { back(PAGE, (e as Error).message, "err"); } };

export async function changeStatus(f: FormData) {
  const s = (await guard())!;
  const id = str(f, "id"), to = str(f, "status"), note = optStr(f, "note");
  if (!UUID.test(id) || !(RECO_STATUSES as readonly string[]).includes(to)) back(PAGE, "Invalid request.", "err");
  if (to === "rejected" && !note) back(PAGE, "Say why when rejecting, so the decision is traceable.", "err");
  const db = await getDb();
  const [cur] = await db.query<{ status: string }>("select status from recommendations where id = $1", [id]);
  if (!cur) back(PAGE, "Not found.", "err");
  const owner = optStr(f, "owner");
  await db.query("update recommendations set status = $2, owner = coalesce($3, owner), updated_at = now() where id = $1", [id, to, owner]);
  if (cur.status !== to || note) await db.query(
    "insert into recommendation_history (recommendation_id, from_status, to_status, note, changed_by) values ($1,$2,$3,$4,$5)", [id, cur.status, to, note, s.email]);
  await audit(s, "recommendation_status", id, { from: cur.status, to });
  back(PAGE, `Updated: ${cur.status} → ${to}.`);
}

export async function createRecommendation(f: FormData) {
  const s = (await guard())!;
  const title = str(f, "title"), description = str(f, "description"), area = str(f, "area"), priority = str(f, "priority");
  if (!title || !description) back(PAGE, "Title and description are required.", "err");
  if (!(RECO_AREAS as readonly string[]).includes(area) || !["high", "medium", "low"].includes(priority)) back(PAGE, "Choose area and priority.", "err");
  const db = await getDb();
  const [r] = await db.query<{ id: string }>(
    `insert into recommendations (title, description, area, priority, status, evidence_summary, owner, created_by) values ($1,$2,$3,$4,'new',$5,$6,$7) returning id`,
    [title.slice(0, 200), description.slice(0, 2000), area, priority, optStr(f, "evidence_summary"), optStr(f, "owner"), s.email]);
  await db.query("insert into recommendation_history (recommendation_id, from_status, to_status, note, changed_by) values ($1, null, 'new', 'Created manually', $2)", [r.id, s.email]);
  await audit(s, "create_recommendation", r.id);
  back(PAGE, "Recommendation created.");
}
