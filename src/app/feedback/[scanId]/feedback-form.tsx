"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import {
  DURATION_LABEL, EASE, EASE_LABEL, IMPROVE_AREAS, IMPROVE_LABEL, IMPROVEMENT, IMPROVEMENT_LABEL, INTENT, INTENT_LABEL,
  LIKED, LIKED_LABEL, USAGE_DURATION, type Ease, type ImproveArea, type Improvement, type Intent, type Liked, type UsageDuration,
} from "@/lib/domain";
import { Button, cx } from "@/components/ui";
import { submitFeedback } from "@/app/journey/actions";

export function FeedbackForm({ scanId, token }: { scanId: string; token: string | null }) {
  const [satisfaction, setSatisfaction] = useState<number | null>(null);
  const [duration, setDuration] = useState<UsageDuration | null>(null);
  const [improvement, setImprovement] = useState<Improvement | null>(null);
  const [ease, setEase] = useState<Ease | null>(null);
  const [liked, setLiked] = useState<Liked[]>([]);
  const [areas, setAreas] = useState<ImproveArea[]>([]);
  const [positive, setPositive] = useState("");
  const [negative, setNegative] = useState("");
  const [intent, setIntent] = useState<Intent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  const empty = satisfaction === null && !duration && !improvement && !ease && !liked.length && !areas.length && !positive.trim() && !negative.trim() && !intent;

  if (sent)
    return (
      <div className="fade-in mt-8 rounded-2xl border border-line bg-surface p-5">
        <p className="font-display text-[28px] leading-tight">Thank you.</p>
        <p className="mt-2 text-[14px] text-ink-2">Your answers go to GOAT&apos;s product team without your contact details. <Link className="underline" href="/my">My data</Link></p>
      </div>
    );

  const submit = () => start(async () => {
    setError(null);
    const r = await submitFeedback({ scanId, token, satisfaction, improvement, ease, duration, liked, improveAreas: areas,
      positiveText: positive.trim() || null, improvementText: negative.trim() || null, intent });
    if (r.ok) setSent(true); else setError(r.error);
  });
  const toggle = <T,>(list: T[], set: (v: T[]) => void, v: T) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <div className="mt-6 space-y-7">
      <Q label="Overall, how satisfied are you?">
        <div className="flex gap-2" role="radiogroup">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} role="radio" aria-checked={satisfaction === n} aria-label={`${n} out of 5`} onClick={() => setSatisfaction(satisfaction === n ? null : n)}
              className={cx("h-12 flex-1 rounded-xl border text-[17px] font-medium", satisfaction === n ? "border-ink bg-ink text-white" : "border-line-strong bg-surface")}>{n}</button>
          ))}
        </div>
        <div className="mt-1.5 flex justify-between text-[12px] text-ink-3"><span>Not at all</span><span>Very</span></div>
      </Q>
      <Q label="How long have you been using it?"><Pills options={USAGE_DURATION} labels={DURATION_LABEL} value={duration} onChange={setDuration} /></Q>
      <Q label="Have you noticed any difference so far?" hint="Your impression only. We read this as an opinion, not as proof of results.">
        <Pills options={IMPROVEMENT} labels={IMPROVEMENT_LABEL} value={improvement} onChange={setImprovement} />
      </Q>
      <Q label="How easy is it to use?"><Pills options={EASE} labels={EASE_LABEL} value={ease} onChange={setEase} /></Q>
      <Q label="What do you like?" hint="Pick any">
        <Pills options={LIKED} labels={LIKED_LABEL} multi={liked} onToggle={(v) => toggle(liked, setLiked, v)} />
      </Q>
      <Q label="What could be better?" hint="Pick any">
        <Pills options={IMPROVE_AREAS} labels={IMPROVE_LABEL} multi={areas} onToggle={(v) => toggle(areas, setAreas, v)} />
      </Q>
      <Q label="Anything you particularly like?"><Text value={positive} onChange={setPositive} /></Q>
      <Q label="Anything we should improve?"><Text value={negative} onChange={setNegative} /></Q>
      <Q label="Would you buy it again?"><Pills options={INTENT} labels={INTENT_LABEL} value={intent} onChange={setIntent} /></Q>
      {error && <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-[13px] text-bad">{error}</p>}
      <Button size="lg" className="w-full" disabled={pending || empty} onClick={submit}>{pending ? "Sending…" : "Send feedback"}</Button>
    </div>
  );
}

function Q({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="text-[15px] font-medium">{label}</legend>
      {hint && <p className="mt-0.5 text-[12px] text-ink-2">{hint}</p>}
      <div className="mt-3">{children}</div>
    </fieldset>
  );
}

function Pills<T extends string>(p: { options: readonly T[]; labels: Record<T, string>; value?: T | null; onChange?: (v: T | null) => void; multi?: T[]; onToggle?: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {p.options.map((o) => {
        const on = p.multi ? p.multi.includes(o) : p.value === o;
        return (
          <button key={o} aria-pressed={on} onClick={() => (p.multi ? p.onToggle?.(o) : p.onChange?.(p.value === o ? null : o))}
            className={cx("h-10 rounded-full border px-4 text-[14px]", on ? "border-ink bg-ink text-white" : "border-line-strong bg-surface")}>{p.labels[o]}</button>
        );
      })}
    </div>
  );
}

function Text({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <textarea value={value} onChange={(e) => onChange(e.target.value.slice(0, 1000))} rows={3}
        className="w-full rounded-xl border border-line-strong bg-surface px-4 py-3 text-[16px]" />
      <p className="text-right text-[11px] text-ink-3">{value.length}/1000</p>
    </div>
  );
}
