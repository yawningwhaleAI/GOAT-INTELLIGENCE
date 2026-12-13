/** Assignment for in-product experiments. Deterministic per customer, so a revisit sees the same variant. */
import type { Db } from "@/lib/db";
import { bucket } from "@/lib/demo/rng";
import type { ProductContent } from "@/content/catalog";

export async function assignConditionerEducation(
  db: Db,
  ctx: { customerId: string; productId: string; campaignId: string | null; ownedProductIds: string[] },
): Promise<{ experimentId: string; variant: "control" | "test" } | null> {
  if (ctx.productId !== "bond-repair-shampoo" || ctx.ownedProductIds.includes("bond-repair-conditioner")) return null;
  if (ctx.campaignId) {
    const [c] = await db.query<{ bundle: string | null }>("select bundle from qr_campaigns where id = $1", [ctx.campaignId]);
    if (c?.bundle) return null; // conditioner already in the pack
  }
  const [exp] = await db.query<{ id: string; allocation_pct: number }>(
    `select id, allocation_pct from experiments where surface = 'routine_conditioner_education' and status = 'running'
       and (start_date is null or start_date <= current_date) and (end_date is null or end_date >= current_date) limit 1`,
  );
  if (!exp) return null;
  return { experimentId: exp.id, variant: bucket(`${ctx.customerId}:${exp.id}`) < exp.allocation_pct ? "test" : "control" };
}

export async function liveProductContent(db: Db): Promise<Record<string, ProductContent>> {
  const rows = await db.query<{ id: string; content: ProductContent }>("select id, content from products where active");
  return Object.fromEntries(rows.map((r) => [r.id, r.content]));
}
