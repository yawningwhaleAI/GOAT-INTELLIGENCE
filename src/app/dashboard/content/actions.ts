"use server";
/** Routine content editing (admin). Versioned; customer-facing claims are checked before saving. */
import { getDb } from "@/lib/db";
import { assertPermission, audit } from "@/lib/auth/session";
import { contentClaimCheck } from "@/lib/ai/grounding";
import type { ProductContent } from "@/content/catalog";
import { back, str } from "@/lib/dashboard/form";

const PAGE = "/dashboard/content";
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

export async function saveContent(f: FormData) {
  let s; try { s = await assertPermission("manageContent"); } catch (e) { back(PAGE, (e as Error).message, "err"); }
  const id = str(f, "product_id");
  const path = `${PAGE}?product=${encodeURIComponent(id)}`;
  const db = await getDb();
  const [cur] = await db.query<{ content: ProductContent; content_version: number; content_status: string }>("select content, content_version, content_status from products where id = $1", [id]);
  if (!cur) back(PAGE, "Unknown product.", "err");
  const next: ProductContent = {
    ...cur.content,
    positioning: str(f, "positioning"), routineRole: str(f, "routineRole"), howToUse: lines(str(f, "howToUse")),
    frequency: str(f, "frequency"), cautions: lines(str(f, "cautions")),
  };
  const status = str(f, "status") === "approved" ? "approved" : "placeholder_pending_approval";
  if (!next.positioning || !next.routineRole || !next.howToUse.length || !next.frequency) back(path, "Positioning, role, at least one step and frequency are required.", "err");
  if (next.howToUse.length > 8 || next.cautions.length > 8 || [next.positioning, next.routineRole, next.frequency, ...next.howToUse, ...next.cautions].some((x) => x.length > 300)) back(path, "Keep it short: up to 8 lines each, 300 characters per line.", "err");
  const check = contentClaimCheck([next.positioning, next.routineRole, next.frequency, ...next.howToUse].join("\n"));
  if (!check.passed) back(path, `Not saved: remove claim wording (${check.flagged.map((x) => `"${x.phrase}"`).join(", ")}). Results and medical claims need substantiation and regulatory sign-off first.`, "err");
  if (JSON.stringify(next) === JSON.stringify(cur.content) && status === cur.content_status) back(path, "No changes.");
  const version = cur.content_version + 1;
  await db.tx(async (t) => {
    await t.query("update products set content = $2, content_version = $3, content_status = $4, content_updated_at = now(), content_updated_by = $5 where id = $1",
      [id, JSON.stringify(next), version, status, s!.email]);
    await t.query("insert into product_content_history (product_id, version, content, status, changed_by) values ($1,$2,$3,$4,$5)", [id, version, JSON.stringify(next), status, s!.email]);
  });
  await audit(s!, "update_content", id, { version, status });
  back(path, `Saved version ${version} (${status === "approved" ? "approved" : "pending approval"}). New routines use it immediately; routines already shown keep their snapshot.`);
}
