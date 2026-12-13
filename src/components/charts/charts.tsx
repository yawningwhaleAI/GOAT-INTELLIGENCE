"use client";
/**
 * Dashboard charts. Rules (dataviz method): one y-axis, thin marks with 4px rounded data ends,
 * 2px lines, legend for >= 2 series, tooltip on hover, every chart has a table view, text in ink
 * tokens (never in series colour).
 */
import { useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS_TEXT, GRID, SERIES } from "./palette";

type Fmt = "pct" | "num" | "score";
const fmt = (v: number | null | undefined, f: Fmt) =>
  v == null || !Number.isFinite(v) ? "—" : f === "pct" ? `${(v * 100).toFixed(0)}%` : f === "score" ? v.toFixed(2) : v.toLocaleString("en-IN");

function Frame({ title, caption, table, children }: { title?: ReactNode; caption?: ReactNode; table: ReactNode; children: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <figure>
      <div className="mb-2 flex items-start justify-between gap-3">
        {title ? <figcaption className="text-[13px] font-medium text-ink">{title}</figcaption> : <span />}
        <button className="shrink-0 text-[12px] text-ink-2 underline underline-offset-2" onClick={() => setAsTable(!asTable)} aria-pressed={asTable}>
          {asTable ? "Chart" : "Table"}
        </button>
      </div>
      {asTable ? <div className="max-h-[420px] overflow-auto">{table}</div> : children}
      {caption && <p className="mt-2 text-[12px] text-ink-2">{caption}</p>}
    </figure>
  );
}

function Tip({ active, payload, label, format, extra }: { active?: boolean; payload?: { name?: string; value?: number; color?: string; payload?: Record<string, unknown> }[]; label?: string; format: Fmt; extra?: (row: Record<string, unknown>) => ReactNode }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload ?? {};
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-[12px] text-ink shadow-sm">
      <p className="font-medium">{String(row.label ?? label ?? "")}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2">
          <span className="inline-block size-2 rounded-full" style={{ background: p.color }} />
          <span className="text-ink-2">{p.name}</span> <span className="font-medium">{fmt(p.value, format)}</span>
        </p>
      ))}
      {extra?.(row)}
    </div>
  );
}

export type BarRow = { label: string; value: number; n?: number; den?: number; note?: string };

/** Horizontal bars, one series. Labels at bar ends. Thin bars (<= 20px). */
export function HBars({ rows, format = "pct", title, caption, valueName = "Value", max }: { rows: BarRow[]; format?: Fmt; title?: ReactNode; caption?: ReactNode; valueName?: string; max?: number }) {
  const h = Math.max(120, rows.length * 34 + 30);
  const table = (
    <table className="w-full text-[12px]">
      <thead className="text-left text-ink-2"><tr><th className="py-1 font-medium">Group</th><th className="py-1 text-right font-medium">{valueName}</th><th className="py-1 text-right font-medium">n</th></tr></thead>
      <tbody className="divide-y divide-line">{rows.map((r) => <tr key={r.label}><td className="py-1.5">{r.label}</td><td className="py-1.5 text-right tabular-nums">{fmt(r.value, format)}</td><td className="py-1.5 text-right tabular-nums text-ink-2">{r.den != null ? `${r.n ?? ""}/${r.den}` : r.n ?? ""}</td></tr>)}</tbody>
    </table>
  );
  return (
    <Frame title={title} caption={caption} table={table}>
      <div style={{ height: h }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ left: 0, right: 48, top: 4, bottom: 4 }} barCategoryGap={8}>
            <CartesianGrid horizontal={false} stroke={GRID} />
            <XAxis type="number" domain={[0, max ?? "auto"]} tick={{ fill: AXIS_TEXT, fontSize: 11 }} tickFormatter={(v) => fmt(v, format)} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="label" width={170} tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={false} tickLine={false} interval={0} />
            <Tooltip cursor={{ fill: "rgba(0,0,0,0.04)" }} content={<Tip format={format} extra={(r) => (r.n != null ? <p className="text-ink-2">n = {String(r.n)}{r.den != null ? ` of ${String(r.den)}` : ""}</p> : null)} />} />
            <Bar dataKey="value" name={valueName} fill={SERIES[0]} barSize={16} radius={[0, 4, 4, 0]} isAnimationActive={false}>
              <LabelList dataKey="value" position="right" formatter={(v: unknown) => fmt(Number(v), format)} style={{ fill: "#1c1b19", fontSize: 11 }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Frame>
  );
}

/** Time series, same unit for every series (never two scales). */
export function Lines({ data, xKey, series, format = "num", title, caption, height = 220, yDomain }: { data: Record<string, unknown>[]; xKey: string; series: { key: string; name: string }[]; format?: Fmt; title?: ReactNode; caption?: ReactNode; height?: number; yDomain?: [number, number] }) {
  const table = (
    <table className="w-full text-[12px]">
      <thead className="text-left text-ink-2"><tr><th className="py-1 font-medium">{xKey}</th>{series.map((s) => <th key={s.key} className="py-1 text-right font-medium">{s.name}</th>)}</tr></thead>
      <tbody className="divide-y divide-line">{data.map((r) => <tr key={String(r[xKey])}><td className="py-1">{String(r[xKey])}</td>{series.map((s) => <td key={s.key} className="py-1 text-right tabular-nums">{fmt(r[s.key] as number, format)}</td>)}</tr>)}</tbody>
    </table>
  );
  return (
    <Frame title={title} caption={caption} table={table}>
      {series.length > 1 && (
        <div className="mb-2 flex flex-wrap gap-4 text-[12px] text-ink-2">
          {series.map((s, i) => <span key={s.key} className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 rounded" style={{ background: SERIES[i] }} />{s.name}</span>)}
        </div>
      )}
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ left: 0, right: 12, top: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey={xKey} tick={{ fill: AXIS_TEXT, fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis domain={yDomain ?? [0, "auto"]} tick={{ fill: AXIS_TEXT, fontSize: 11 }} axisLine={false} tickLine={false} width={40} tickFormatter={(v) => fmt(v, format)} />
            <Tooltip content={<Tip format={format} />} cursor={{ stroke: AXIS_TEXT, strokeDasharray: "3 3" }} />
            {series.map((s, i) => (
              <Line key={s.key} dataKey={s.key} name={s.name} stroke={SERIES[i]} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }} connectNulls isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Frame>
  );
}

export type CiRow = { label: string; mean: number; lo: number; hi: number; n: number; flag?: string; href?: string };

/** Mean with 95% interval per group (dot + whisker), on a fixed 1-5 scale with the overall mean marked. */
export function MeanCI({ rows, overall, title, caption, min = 1, max = 5 }: { rows: CiRow[]; overall?: number; title?: ReactNode; caption?: ReactNode; min?: number; max?: number }) {
  const x = (v: number) => `${((Math.min(max, Math.max(min, v)) - min) / (max - min)) * 100}%`;
  const table = (
    <table className="w-full text-[12px]">
      <thead className="text-left text-ink-2"><tr><th className="py-1 font-medium">Group</th><th className="py-1 text-right font-medium">Mean</th><th className="py-1 text-right font-medium">95% interval</th><th className="py-1 text-right font-medium">n</th></tr></thead>
      <tbody className="divide-y divide-line">{rows.map((r) => <tr key={r.label}><td className="py-1.5">{r.label}</td><td className="py-1.5 text-right tabular-nums">{r.mean.toFixed(2)}</td><td className="py-1.5 text-right tabular-nums">{r.lo.toFixed(2)}–{r.hi.toFixed(2)}</td><td className="py-1.5 text-right tabular-nums">{r.n}</td></tr>)}</tbody>
    </table>
  );
  return (
    <Frame title={title} caption={caption} table={table}>
      <div className="space-y-1">
        {rows.map((r) => {
          const body = (
            <div className="grid grid-cols-[170px_1fr_88px] items-center gap-3 rounded-md px-1 py-1.5 hover:bg-black/[0.03]" title={`${r.label}: ${r.mean.toFixed(2)} (95% ${r.lo.toFixed(2)}–${r.hi.toFixed(2)}), n=${r.n}`}>
              <span className="truncate text-[12px] text-ink">{r.label}</span>
              <span className="relative block h-4">
                <span className="absolute inset-y-[7px] left-0 right-0 bg-line" />
                {overall != null && <span className="absolute inset-y-0 w-px bg-ink-3" style={{ left: x(overall) }} />}
                <span className="absolute top-[6px] h-1 rounded-full" style={{ left: x(r.lo), width: `calc(${x(r.hi)} - ${x(r.lo)})`, background: SERIES[0], opacity: 0.45 }} />
                <span className="absolute top-[3px] size-2.5 -translate-x-1/2 rounded-full ring-2 ring-white" style={{ left: x(r.mean), background: SERIES[0] }} />
              </span>
              <span className="text-right text-[12px] tabular-nums text-ink">{r.mean.toFixed(2)} <span className="text-ink-3">n={r.n}</span>{r.flag && <span className="ml-1 text-ink-2">{r.flag}</span>}</span>
            </div>
          );
          return r.href ? <a key={r.label} href={r.href} className="block">{body}</a> : <div key={r.label}>{body}</div>;
        })}
        <div className="grid grid-cols-[170px_1fr_88px] gap-3 px-1 text-[11px] text-ink-3">
          <span />
          <span className="flex justify-between">{Array.from({ length: max - min + 1 }, (_, i) => <span key={i}>{min + i}</span>)}</span>
          <span />
        </div>
      </div>
    </Frame>
  );
}
