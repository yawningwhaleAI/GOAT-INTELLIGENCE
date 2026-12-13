"use client";
/** URL-driven filters in one row above the charts. Every page that shows analytics reads the same params. */
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import type { FilterOptions } from "@/app/dashboard/view";

const LABELS: Record<keyof FilterOptions, string> = { product: "Product", concern: "Concern", region: "Region", channel: "Stock channel", cohort: "Cohort", source: "Data" };

export function FilterBar({ options, keys = ["product", "concern", "region", "channel", "cohort", "source"], dates = true }: { options: FilterOptions; keys?: (keyof FilterOptions)[]; dates?: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const set = (k: string, v: string) => {
    const q = new URLSearchParams(sp.toString());
    if (v && v !== "all") q.set(k, v); else q.delete(k);
    start(() => router.replace(`${path}?${q.toString()}`, { scroll: false }));
  };
  const active = [...sp.keys()].some((k) => k in LABELS || k === "from" || k === "to");
  const ctl = "h-8 rounded-lg border border-line-strong bg-surface px-2 text-[12px] text-ink";
  return (
    <div className={`mb-6 flex flex-wrap items-center gap-2 ${pending ? "opacity-60" : ""}`} role="group" aria-label="Filters">
      {dates && (
        <>
          <label className="flex items-center gap-1 text-[12px] text-ink-2">From <input type="date" className={ctl} value={sp.get("from") ?? ""} onChange={(e) => set("from", e.target.value)} /></label>
          <label className="flex items-center gap-1 text-[12px] text-ink-2">To <input type="date" className={ctl} value={sp.get("to") ?? ""} onChange={(e) => set("to", e.target.value)} /></label>
        </>
      )}
      {keys.map((k) => (
        <select key={k} aria-label={LABELS[k]} className={ctl} value={sp.get(k) ?? "all"} onChange={(e) => set(k, e.target.value)}>
          <option value="all">{LABELS[k]}: all</option>
          {options[k].map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ))}
      {active && <button className="text-[12px] text-ink-2 underline underline-offset-2" onClick={() => start(() => router.replace(path, { scroll: false }))}>Clear</button>}
    </div>
  );
}
