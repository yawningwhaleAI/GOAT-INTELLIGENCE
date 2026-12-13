/** Small design-system primitives. Server-safe (no hooks). */
import clsx from "clsx";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export const cx = clsx;

export function Wordmark({ className, sub }: { className?: string; sub?: string }) {
  return (
    <span className={cx("inline-flex items-baseline gap-2", className)}>
      <span className="font-display text-[1.6em] leading-none tracking-tight">GOAT</span>
      {sub && <span className="text-[0.7em] uppercase tracking-[0.18em] text-ink-2">{sub}</span>}
    </span>
  );
}

type BtnVariant = "primary" | "secondary" | "ghost" | "danger";
const btn: Record<BtnVariant, string> = {
  primary: "bg-ink text-white hover:bg-black disabled:bg-ink-3",
  secondary: "bg-surface text-ink border border-line-strong hover:border-ink",
  ghost: "text-ink-2 hover:text-ink hover:bg-black/5",
  danger: "bg-bad text-white hover:opacity-90",
};
export function buttonClass(variant: BtnVariant = "primary", size: "sm" | "md" | "lg" = "md") {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-full font-medium transition-colors disabled:cursor-not-allowed",
    size === "sm" ? "h-8 px-3 text-sm" : size === "lg" ? "h-12 px-6 text-base" : "h-10 px-4 text-sm",
    btn[variant],
  );
}
export function Button({ variant = "primary", size = "md", className, ...p }: ComponentProps<"button"> & { variant?: BtnVariant; size?: "sm" | "md" | "lg" }) {
  return <button className={cx(buttonClass(variant, size), className)} {...p} />;
}
export function ButtonLink({ variant = "primary", size = "md", className, ...p }: ComponentProps<typeof Link> & { variant?: BtnVariant; size?: "sm" | "md" | "lg" }) {
  return <Link className={cx(buttonClass(variant, size), className)} {...p} />;
}

export function Card({ className, children, ...p }: ComponentProps<"section">) {
  return (
    <section className={cx("rounded-2xl border border-line bg-surface", className)} {...p}>
      {children}
    </section>
  );
}
export function CardHeader({ title, subtitle, right, className }: { title: ReactNode; subtitle?: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cx("flex items-start justify-between gap-4 px-5 pt-5", className)}>
      <div>
        <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
        {subtitle && <p className="mt-0.5 text-[13px] text-ink-2">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

type Tone = "neutral" | "accent" | "good" | "warn" | "bad" | "info";
const tone: Record<Tone, string> = {
  neutral: "bg-black/[0.05] text-ink-2",
  accent: "bg-accent-soft text-accent-ink",
  good: "bg-good-soft text-good",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
  info: "bg-info-soft text-[#1d4f91]",
};
export function Badge({ children, tone: t = "neutral", className, title }: { children: ReactNode; tone?: Tone; className?: string; title?: string }) {
  return (
    <span title={title} className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium", tone[t], className)}>
      {children}
    </span>
  );
}

export const CONFIDENCE_TONE: Record<string, Tone> = { high: "good", medium: "info", low: "warn", preliminary: "warn" };
export function ConfidenceBadge({ level }: { level: string }) {
  const icon = level === "high" ? "●●●" : level === "medium" ? "●●○" : level === "low" ? "●○○" : "○○○";
  return (
    <Badge tone={CONFIDENCE_TONE[level] ?? "neutral"} title="Confidence is set by sample size and statistical tests, not by AI.">
      <span aria-hidden className="tracking-[-0.1em]">{icon}</span>
      {level === "preliminary" ? "Preliminary" : `${level[0].toUpperCase()}${level.slice(1)} confidence`}
    </Badge>
  );
}

/** Every KPI says how it is measured. */
export type MeasureKind = "measured" | "proxy" | "needs_integration" | "stated";
export const MEASURE_META: Record<MeasureKind, { label: string; tone: Tone; help: string }> = {
  measured: { label: "Measured", tone: "good", help: "Directly recorded by this product." },
  proxy: { label: "Proxy", tone: "warn", help: "An indirect signal. Read alongside the definition." },
  stated: { label: "Stated, not observed", tone: "warn", help: "What customers say they will do, not what they did." },
  needs_integration: { label: "Needs integration", tone: "neutral", help: "Requires platform, order or finance data that is not connected." },
};
export function MeasureBadge({ kind }: { kind: MeasureKind }) {
  const m = MEASURE_META[kind];
  return <Badge tone={m.tone} title={m.help}>{m.label}</Badge>;
}

export function Stat({ label, value, sub, kind, href }: { label: string; value: ReactNode; sub?: ReactNode; kind: MeasureKind; href?: string }) {
  const body = (
    <div className="flex h-full flex-col justify-between gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[13px] text-ink-2">{label}</span>
        <MeasureBadge kind={kind} />
      </div>
      <div>
        <div className="text-[28px] font-semibold leading-none tracking-tight">{value}</div>
        {sub && <div className="mt-1.5 text-[12px] text-ink-2">{sub}</div>}
      </div>
    </div>
  );
  return (
    <Card className={cx("min-h-[118px]", href && "transition-colors hover:border-line-strong")}>
      {href ? <Link href={href} className="block h-full">{body}</Link> : body}
    </Card>
  );
}

export function PageHeader({ title, description, right }: { title: string; description?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-3xl">
        <h1 className="font-display text-[34px] leading-tight tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-[14px] leading-relaxed text-ink-2">{description}</p>}
      </div>
      {right}
    </div>
  );
}

export function Note({ children, tone: t = "neutral", className }: { children: ReactNode; tone?: Tone; className?: string }) {
  return <div className={cx("rounded-xl px-4 py-3 text-[13px] leading-relaxed", tone[t], className)}>{children}</div>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line-strong px-6 py-10 text-center">
      <p className="text-[14px] font-medium">{title}</p>
      {children && <div className="mt-1 text-[13px] text-ink-2">{children}</div>}
    </div>
  );
}

export const fmtPct = (x: number, dp = 0) => (Number.isFinite(x) ? `${(x * 100).toFixed(dp)}%` : "—");
export const fmtNum = (x: number, dp = 0) => (Number.isFinite(x) ? x.toLocaleString("en-IN", { maximumFractionDigits: dp, minimumFractionDigits: dp }) : "—");
export const fmtDate = (s: string | Date) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
/** YYYY-MM-DD from a DB date (Date object or string). */
export const ymd = (v: unknown): string => (v == null || v === "" ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
