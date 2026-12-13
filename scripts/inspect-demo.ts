/** Builds the demo database in memory and prints what the analytics find. `npm run demo:inspect` */
import { getDb } from "@/lib/db";
import { loadFacts } from "@/lib/analytics/data";
import { overview, satisfactionBy, themeSummary, conditionerProxy, experimentReadout } from "@/lib/analytics/metrics";

async function main() {
  process.env.PGLITE_DATA_DIR ??= "memory://";
  const t = Date.now();
  const db = await getDb();
  console.log(`DB ready in ${Date.now() - t} ms (${db.driver})`);
  for (const tbl of ["customers", "qr_scans", "customer_profiles", "feedback", "engagement_events", "consent_records", "customer_contacts", "ai_insights", "recommendations", "experiments"]) {
    const [r] = await db.query<{ n: number }>(`select count(*)::int as n from ${tbl}`);
    console.log(tbl.padEnd(20), r.n);
  }
  const f = await loadFacts(db);
  const o = overview(f);
  console.log("overview", JSON.stringify({ scans: o.scans, customers: o.customers, sat: o.satisfaction, profile: o.profileRate, fb: o.feedbackRate, topConcern: o.topConcern?.label }, null, 0));
  console.log("sat by product", satisfactionBy(f, "product").map((r) => `${r.label}: ${r.mean.toFixed(2)} (n=${r.n})`).join(" | "));
  const ts = themeSummary(f);
  console.log("themes", ts.themes.slice(0, 8).map((t) => `${t.key}:${t.mentions}/${t.negative}`).join(" "));
  console.log("attach", JSON.stringify(conditionerProxy(f)).slice(0, 300));
  console.log("experiment", JSON.stringify(experimentReadout(f, "6f1c2d3e-0a1b-4c2d-8e3f-000000000001")));
  const ins = await db.query<{ title: string; confidence: string; grounding: { passed: boolean; unverified: string[] } }>("select title, confidence, grounding from ai_insights");
  for (const i of ins) console.log(`- [${i.confidence}] ${i.title} grounding=${i.grounding.passed ? "ok" : "UNVERIFIED " + i.grounding.unverified.join(",")}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
