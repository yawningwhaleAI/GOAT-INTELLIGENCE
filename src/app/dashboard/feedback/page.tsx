import { Suspense } from "react";
import { can, SENTIMENTS, THEME_LABEL, type Theme } from "@/lib/domain";
import { audit } from "@/lib/auth/session";
import { describeFilters } from "@/lib/analytics/filters";
import { dimLabel, drilldown, emergingThemes, SAT_DIM_LABEL, SAT_DIMS, themeSummary, type SatDim } from "@/lib/analytics/metrics";
import { productName } from "@/lib/analytics/metrics";
import { FilterBar } from "@/components/filter-bar";
import { HBars } from "@/components/charts/charts";
import { Badge, Note, PageHeader, fmtDate, fmtPct } from "@/components/ui";
import { filterOptions, loadView, type SP } from "../view";
import { Section, redact } from "../parts";

export const metadata = { title: "Feedback themes" };

export default async function Feedback({ searchParams }: { searchParams: Promise<SP> }) {
  const { sp, session, facts, all, filters } = await loadView(searchParams);
  const ts = themeSummary(facts);
  const em = emergingThemes(facts);
  const theme = typeof sp.theme === "string" && sp.theme in THEME_LABEL ? (sp.theme as Theme) : null;
  const dim = (SAT_DIMS as readonly string[]).includes(String(sp.dim)) ? (sp.dim as SatDim) : null;
  const value = typeof sp.value === "string" ? sp.value : null;
  const canRead = can(session.role, "viewVerbatims");
  let pool = facts.feedback.filter((x) => x.positive_feedback || x.improvement_feedback);
  if (theme) pool = pool.filter((x) => x.themes.includes(theme));
  if (dim && value) { const ids = new Set(drilldown(facts, dim, value).ids); pool = pool.filter((x) => ids.has(x.feedback_id)); }
  const shown = canRead ? [...pool].sort((a, b) => b.submitted_at.getTime() - a.submitted_at.getTime()).slice(0, 40) : [];
  if (canRead && shown.length) await audit(session, "view_verbatims", "feedback", { count: shown.length, theme, dim, value, filters: describeFilters(filters) });
  const q = (extra: Record<string, string | null>) => {
    const p = new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === "string") as [string, string][]);
    for (const [k, v] of Object.entries(extra)) if (v == null) p.delete(k); else p.set(k, v);
    return `/dashboard/feedback?${p}#comments`;
  };

  return (
    <>
      <PageHeader title="Feedback themes" description={`Themes are assigned to written comments by the classifier (rules, or Claude when configured). ${ts.withText} of ${ts.total} responses in view include text.`} />
      <Suspense><FilterBar options={filterOptions(all)} /></Suspense>

      <div className="mb-6 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Section title="What customers write about" subtitle="Share of text responses mentioning each theme (one comment can raise several).">
          <HBars rows={ts.themes.map((t) => ({ label: t.label, value: t.share, n: t.mentions, den: ts.withText }))} valueName="Mentions" />
          <table className="mt-4 w-full text-[12px]">
            <thead className="text-left text-ink-2"><tr><th className="py-1 font-medium">Theme</th><th className="text-right font-medium">Mentions</th><th className="text-right font-medium">As a complaint</th><th className="pl-3 font-medium">Most mentioned for</th></tr></thead>
            <tbody className="divide-y divide-line tabular-nums">{ts.themes.map((t) => (
              <tr key={t.key}><td className="py-1"><a className="hover:underline" href={q({ theme: t.key })}>{t.label}</a></td><td className="text-right">{t.mentions}</td><td className="text-right">{fmtPct(t.negativeShare)}</td><td className="pl-3">{t.topProduct ? productName(t.topProduct) : "—"}</td></tr>
            ))}</tbody>
          </table>
        </Section>
        <div className="space-y-4">
          <Section title="Tone of comments">
            <ul className="grid grid-cols-2 gap-2 text-[13px]">
              {SENTIMENTS.map((s) => <li key={s} className="flex justify-between rounded-lg bg-black/[0.03] px-3 py-1.5"><span className="capitalize">{s}</span><span className="tabular-nums">{(ts.sentiment as Record<string, number>)[s] ?? 0}</span></li>)}
            </ul>
            {ts.highSeverity > 0 && <Note tone="bad" className="mt-3">{ts.highSeverity} comment(s) flagged high severity (possible irritation or safety issue). Review them first; route to customer care per GOAT&apos;s process.</Note>}
          </Section>
          <Section title="Rising complaints" subtitle={`Last 30 days (n=${em.recentN}) vs the 60 days before (n=${em.baselineN}).`}>
            <table className="w-full text-[12px]">
              <thead className="text-left text-ink-2"><tr><th className="py-1 font-medium">Theme</th><th className="text-right font-medium">Before</th><th className="text-right font-medium">Recent</th><th className="text-right font-medium">p</th></tr></thead>
              <tbody className="divide-y divide-line tabular-nums">{em.rows.slice(0, 8).map((r) => (
                <tr key={r.key}><td className="py-1">{r.label}</td><td className="text-right">{fmtPct(r.baselineRate)}</td><td className="text-right">{fmtPct(r.recentRate)}</td><td className="text-right">{Number.isFinite(r.p) ? r.p.toFixed(3) : "—"}</td></tr>
              ))}</tbody>
            </table>
            <p className="mt-2 text-[11px] text-ink-3">Small samples: a rise is a prompt to read comments, not a confirmed trend.</p>
          </Section>
        </div>
      </div>

      <Section title={<span id="comments" className="scroll-mt-6">Comments</span>}
        subtitle={<>{pool.length} matching{theme && <> · theme <b>{THEME_LABEL[theme]}</b></>}{dim && value && <> · {SAT_DIM_LABEL[dim]} = <b>{dimLabel(dim, value)}</b></>}{(theme || dim) && <> · <a className="underline" href={q({ theme: null, dim: null, value: null })}>clear</a></>}</>}>
        {!canRead ? (
          <Note>Your role sees aggregates only. Analysts and admins can read individual comments; every view is written to the access log.</Note>
        ) : shown.length ? (
          <ul className="divide-y divide-line">
            {shown.map((x) => (
              <li key={x.feedback_id} className="py-3">
                <div className="mb-1 flex flex-wrap items-center gap-2 text-[12px] text-ink-2">
                  <span>{productName(x.product_id)}</span><span>·</span><span>{fmtDate(x.submitted_at)}</span>
                  {x.satisfaction_score != null && <><span>·</span><span>{x.satisfaction_score}/5</span></>}
                  {x.themes.filter((t) => t !== "other").map((t) => <Badge key={t} tone={x.negative_themes.includes(t) ? "warn" : "neutral"}>{THEME_LABEL[t as Theme] ?? t}</Badge>)}
                  {x.severity === "high" && <Badge tone="bad">high severity</Badge>}
                  {x.data_source !== "synthetic" && <Badge tone="info">{x.data_source}</Badge>}
                </div>
                {x.positive_feedback && <p className="text-[14px]"><span className="text-ink-3">Liked: </span>{redact(x.positive_feedback)}</p>}
                {x.improvement_feedback && <p className="text-[14px]"><span className="text-ink-3">Improve: </span>{redact(x.improvement_feedback)}</p>}
              </li>
            ))}
          </ul>
        ) : <p className="text-[13px] text-ink-2">No comments match.</p>}
        {canRead && pool.length > shown.length && <p className="mt-2 text-[12px] text-ink-3">Showing the 40 most recent. Narrow the filters to see others.</p>}
      </Section>
    </>
  );
}
