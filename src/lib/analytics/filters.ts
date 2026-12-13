/** Dashboard filters: parsed from the URL, applied consistently to customers, scans, feedback and events. */
import type { Facts } from "./data";

export type Filters = {
  from?: string; // YYYY-MM-DD inclusive
  to?: string; // YYYY-MM-DD inclusive
  product?: string;
  concern?: string;
  region?: string; // postal region code
  channel?: string;
  cohort?: string; // YYYY-MM of first scan
  source?: string; // synthetic | demo_entry | live
};
export const FILTER_KEYS: (keyof Filters)[] = ["from", "to", "product", "concern", "region", "channel", "cohort", "source"];

export function parseFilters(sp: Record<string, string | string[] | undefined>): Filters {
  const f: Filters = {};
  for (const k of FILTER_KEYS) {
    const v = sp[k];
    const s = Array.isArray(v) ? v[0] : v;
    if (s && s !== "all") f[k] = s;
  }
  if (f.from && !/^\d{4}-\d{2}-\d{2}$/.test(f.from)) delete f.from;
  if (f.to && !/^\d{4}-\d{2}-\d{2}$/.test(f.to)) delete f.to;
  return f;
}

export const describeFilters = (f: Filters) =>
  FILTER_KEYS.filter((k) => f[k]).map((k) => `${k}=${f[k]}`).join(", ") || "no filters";

export function applyFilters(facts: Facts, f: Filters): Facts {
  const fromT = f.from ? Date.parse(`${f.from}T00:00:00Z`) : -Infinity;
  const toT = f.to ? Date.parse(`${f.to}T23:59:59Z`) : Infinity;
  const inRange = (t: Date) => t.getTime() >= fromT && t.getTime() <= toT;

  const custOk = new Set(
    facts.customers
      .filter(
        (c) =>
          (!f.concern || c.primary_concern === f.concern) &&
          (!f.region || c.postal_region === f.region) &&
          (!f.cohort || c.cohort === f.cohort) &&
          (!f.source || c.data_source === f.source),
      )
      .map((c) => c.customer_id),
  );
  const scans = facts.scans.filter(
    (s) => custOk.has(s.customer_id) && (!f.product || s.product_id === f.product) && (!f.channel || s.channel === f.channel) && inRange(s.scanned_at),
  );
  const inView = new Set(scans.map((s) => s.customer_id));
  const feedback = facts.feedback.filter(
    (x) => custOk.has(x.customer_id) && (!f.product || x.product_id === f.product) && (!f.channel || x.channel === f.channel) && inRange(x.submitted_at),
  );
  const scanIds = new Set(scans.map((s) => s.scan_id));
  const events = facts.events.filter((e) => inView.has(e.customer_id) && (e.scan_id == null || scanIds.has(e.scan_id)) && inRange(e.occurred_at));
  return { customers: facts.customers.filter((c) => inView.has(c.customer_id)), scans, feedback, events, asOf: facts.asOf };
}
