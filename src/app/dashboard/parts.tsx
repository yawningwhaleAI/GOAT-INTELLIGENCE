/** Server-rendered building blocks shared by dashboard pages. */
import Link from "next/link";
import type { ReactNode } from "react";
import { LEVEL_META } from "@/lib/domain";
import { PHASE_LABEL, type Level, type programmeClock } from "@/lib/analytics/measurement";
import { Badge, Card, Empty, MeasureBadge, cx, fmtDate } from "@/components/ui";

export const LEVEL_STATUS: Record<Level["status"], { label: string; tone: "good" | "warn" | "neutral" | "info" }> = {
  reported: { label: "Reported", tone: "good" },
  accumulating: { label: "Accumulating", tone: "info" },
  locked: { label: "Locked (too early)", tone: "neutral" },
  unavailable: { label: "Unavailable", tone: "warn" },
};

export function NoAccess({ what }: { what: string }) {
  return <Empty title="Your role can't open this page">{what}</Empty>;
}

export function ClockBanner({ clock }: { clock: ReturnType<typeof programmeClock> }) {
  if (!clock.launchDate)
    return <div className="mb-6 rounded-xl border border-line bg-surface px-4 py-3 text-[13px]">Programme launch date not set. An admin sets it on <Link className="underline" href="/dashboard/measurement">Measurement</Link>; until then only engagement and feedback are reported.</div>;
  const steps = [
    { label: "Launch", date: clock.launchDate },
    { label: "Intent reporting", date: clock.intentFrom! },
    { label: "Repeat read opens", date: clock.repeatReadFrom! },
    { label: "Repeat read closes", date: clock.repeatReadTo! },
  ];
  return (
    <Card className="mb-6 px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[14px]"><span className="font-semibold">Programme day {clock.day}</span> <span className="text-ink-2">· {PHASE_LABEL[clock.phase]}</span></p>
        <Link href="/dashboard/definitions#ladder" className="text-[12px] text-ink-2 underline underline-offset-2">Why reporting is staged</Link>
      </div>
      <ol className="mt-3 grid grid-cols-4 gap-2 text-[11px]">
        {steps.map((s) => {
          const passed = new Date(s.date) <= new Date(Date.parse(clock.launchDate!) + (clock.day ?? 0) * 86_400_000);
          return (
            <li key={s.label} className={cx("border-t-2 pt-1.5", passed ? "border-ink" : "border-line-strong")}>
              <p className="font-medium text-ink">{s.label}</p>
              <p className="text-ink-2">{fmtDate(s.date)}</p>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

export function LevelCard({ level, compact }: { level: Level; compact?: boolean }) {
  const meta = LEVEL_META[level.level];
  const st = LEVEL_STATUS[level.status];
  const shown = compact ? level.metrics.slice(0, 2) : level.metrics;
  return (
    <Card className="flex flex-col p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[14px] font-semibold">{meta.label}</p>
          <p className="text-[12px] text-ink-2">{meta.what}</p>
        </div>
        <Badge tone={st.tone}>{st.label}</Badge>
      </div>
      <div className="mt-3 flex-1 space-y-2.5">
        {shown.length ? shown.map((m) => (
          <div key={m.label}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[12px] text-ink-2">{m.label}</span>
              {!compact && <MeasureBadge kind={m.kind} />}
            </div>
            <p className="text-[20px] font-semibold leading-tight tabular-nums">{m.display}
              {m.den != null && <span className="ml-1.5 text-[12px] font-normal text-ink-3">{m.num?.toLocaleString("en-IN")}/{m.den.toLocaleString("en-IN")}</span>}
            </p>
            {!compact && m.note && <p className="text-[11px] text-ink-3">{m.note}</p>}
          </div>
        )) : <p className="text-[13px] text-ink-3">Not reported yet.</p>}
      </div>
      <p className="mt-3 border-t border-line pt-2 text-[11px] leading-snug text-ink-2">{level.statusNote}</p>
    </Card>
  );
}

export function Section({ title, subtitle, right, children, className }: { title: ReactNode; subtitle?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={cx("p-5", className)}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {subtitle && <p className="mt-0.5 text-[12px] text-ink-2">{subtitle}</p>}
        </div>
        {right}
      </div>
      {children}
    </Card>
  );
}

/** One-line result of the last form action (from ?ok= / ?err=). */
export function Flash({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const ok = typeof sp.ok === "string" ? sp.ok : null;
  const err = typeof sp.err === "string" ? sp.err : null;
  if (!ok && !err) return null;
  return <p role="status" className={cx("mb-5 rounded-xl px-4 py-2.5 text-[13px]", err ? "bg-bad-soft text-bad" : "bg-good-soft text-good")}>{err ?? ok}</p>;
}

export const inputCls = "h-9 rounded-lg border border-line-strong bg-surface px-2.5 text-[13px] text-ink";
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1 text-[12px] font-medium text-ink-2">
      {label}
      {children}
      {hint && <span className="font-normal text-ink-3">{hint}</span>}
    </label>
  );
}

/** Link-based segmented control that keeps the other query params. */
export function Tabs({ sp, param, options, path }: { sp: Record<string, string | string[] | undefined>; param: string; options: { value: string; label: string }[]; path: string }) {
  const cur = (typeof sp[param] === "string" ? sp[param] : options[0]?.value) as string;
  const href = (v: string) => {
    const q = new URLSearchParams();
    for (const [k, val] of Object.entries(sp)) if (typeof val === "string" && !["ok", "err", "value", param].includes(k)) q.set(k, val);
    q.set(param, v);
    return `${path}?${q.toString()}`;
  };
  return (
    <div className="flex flex-wrap gap-1" role="tablist">
      {options.map((o) => (
        <Link key={o.value} role="tab" aria-selected={cur === o.value} href={href(o.value)} scroll={false}
          className={cx("rounded-full px-3 py-1 text-[12px]", cur === o.value ? "bg-ink text-white" : "bg-black/[0.04] text-ink-2 hover:text-ink")}>{o.label}</Link>
      ))}
    </div>
  );
}

/** Mask anything that looks like contact details before showing customer text to staff. */
export const redact = (s: string) =>
  s.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email removed]").replace(/(\+?\d[\d\s-]{8,}\d)/g, "[number removed]");
