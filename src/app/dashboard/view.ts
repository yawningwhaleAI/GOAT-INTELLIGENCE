/** Shared loader for dashboard pages: session + role check, URL filters, and the filtered fact tables. */
import { cache } from "react";
import { getDb } from "@/lib/db";
import { requireStaff } from "@/lib/auth/session";
import { loadFacts } from "@/lib/analytics/data";
import { applyFilters, parseFilters, type Filters } from "@/lib/analytics/filters";
import { filterMeasurement, loadMeasurement } from "@/lib/analytics/measurement";
import { CATALOG } from "@/content/catalog";
import { CHANNEL_LABEL, CONCERN_LABEL, CONCERNS, POSTAL_REGIONS, REGION_LABEL, STOCK_CHANNELS, type Permission } from "@/lib/domain";

export type SP = Record<string, string | string[] | undefined>;

const facts = cache(async () => loadFacts(await getDb()));
const measurement = cache(async () => loadMeasurement(await getDb()));

export async function loadView(spPromise: Promise<SP>, permission: Permission = "viewAggregates") {
  const sp = await spPromise;
  const { session, allowed } = await requireStaff(permission);
  const filters = parseFilters(sp);
  const all = await facts();
  const f = applyFilters(all, filters);
  return { sp, session, allowed, filters, all, facts: f };
}

export async function loadMeasurementView(filters: Filters, f: Awaited<ReturnType<typeof facts>>) {
  return filterMeasurement(await measurement(), filters, f);
}

export function filterOptions(all: Awaited<ReturnType<typeof facts>>) {
  const cohorts = [...new Set(all.customers.map((c) => c.cohort).filter(Boolean) as string[])].sort();
  return {
    product: CATALOG.map((p) => ({ value: p.id, label: p.name })),
    concern: CONCERNS.map((c) => ({ value: c, label: CONCERN_LABEL[c] })),
    region: POSTAL_REGIONS.map((r) => ({ value: r, label: REGION_LABEL[r] })),
    channel: STOCK_CHANNELS.map((c) => ({ value: c, label: CHANNEL_LABEL[c] })),
    cohort: cohorts.map((c) => ({ value: c, label: c })),
    source: [
      { value: "synthetic", label: "Synthetic (simulated)" },
      { value: "demo_entry", label: "Demo entries" },
      { value: "live", label: "Live" },
    ],
  };
}
export type FilterOptions = ReturnType<typeof filterOptions>;

/** Keep the current filters when linking between dashboard pages. */
export const withFilters = (path: string, filters: Filters, extra: Record<string, string> = {}) => {
  const q = new URLSearchParams({ ...(filters as Record<string, string>), ...extra });
  const s = q.toString();
  return s ? `${path}?${s}` : path;
};
