"use client";
/**
 * The customer QR journey (mobile-first). Screens:
 *   welcome + age gate -> privacy notice + personalisation consent -> (product) -> concern -> routine
 *   -> message preferences (unbundled, unticked) -> done
 * Under-18s and anyone who declines get plain usage instructions and nothing is stored.
 */
import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import type { ProductContent } from "@/content/catalog";
import { CONCERNS, CONCERN_LABEL, type Concern } from "@/lib/domain";
import type { Routine } from "@/lib/routine";
import { ProductArt } from "@/components/product-art";
import { Button, Wordmark, cx } from "@/components/ui";
import { confirmProductAndGetRoutine, savePreferences, saveProfile, startJourney, trackEvent } from "./actions";

export type JourneyProduct = { id: string; name: string; category: string; sizeLabel: string; content: ProductContent; approved: boolean };
type Props = {
  campaign: { id: string; productId: string; channelLabel: string } | null;
  products: JourneyProduct[];
  consent: { personalisation: string; feedbackCheckIn: string; marketingReminders: string };
  notice: { collect: string[]; dont: string[]; minimumAge: number };
  demo: boolean;
};
type Step = "welcome" | "under18" | "notice" | "plain" | "product" | "concern" | "routine" | "prefs" | "done";
const FLOW: Step[] = ["welcome", "notice", "concern", "routine", "prefs", "done"];

export function Journey({ campaign, products, consent, notice, demo }: Props) {
  const [step, setStep] = useState<Step>("welcome");
  const [productId, setProductId] = useState<string | null>(campaign?.productId ?? null);
  const [agreed, setAgreed] = useState(false);
  const [scanId, setScanId] = useState<string | null>(null);
  const [primary, setPrimary] = useState<Concern | null>(null);
  const [secondary, setSecondary] = useState<Concern | null>(null);
  const [pin, setPin] = useState("");
  const [routine, setRoutine] = useState<Routine | null>(null);
  const [routineId, setRoutineId] = useState<string | null>(null);
  const [feedbackCheckIn, setFeedbackCheckIn] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [channel, setChannel] = useState<"whatsapp" | "email">("whatsapp");
  const [contact, setContact] = useState("");
  const [savedPrefs, setSavedPrefs] = useState<{ any: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const product = products.find((p) => p.id === productId) ?? null;

  const go = (s: Step) => { setError(null); setStep(s); window.scrollTo({ top: 0 }); };
  const run = (fn: () => Promise<void>) => start(async () => { setError(null); try { await fn(); } catch { setError("Something went wrong. Please try again."); } });

  const begin = () => run(async () => {
    const r = await startJourney({ campaignId: campaign?.id ?? null, productId, ageConfirmed: true, agreed: true });
    if (!r.ok) return setError(r.error);
    setScanId(r.scanId);
    go("concern");
  });
  const loadRoutine = async (id: string) => {
    const r = await confirmProductAndGetRoutine({ scanId: id });
    if (!r.ok) return setError(r.error);
    setRoutine(r.routine);
    setRoutineId(r.routineId);
    go("routine");
  };
  const submitProfile = (skip: boolean) => run(async () => {
    if (!scanId) return;
    if (!skip) {
      if (!primary) return setError("Choose your main concern, or skip this step.");
      const r = await saveProfile({ scanId, primaryConcern: primary, secondaryConcern: secondary, pinCode: pin.trim() || null });
      if (!r.ok) return setError(r.error);
    }
    await loadRoutine(scanId);
  });
  const submitPrefs = (none: boolean) => run(async () => {
    if (!scanId) return;
    const fb = none ? false : feedbackCheckIn, mk = none ? false : marketing;
    const r = await savePreferences({ scanId, feedbackCheckIn: fb, marketingReminders: mk, channel: fb || mk ? channel : null, contact: fb || mk ? contact.trim() : null });
    if (!r.ok) return setError(r.error);
    setSavedPrefs({ any: fb || mk });
    go("done");
  });
  const track = (type: Parameters<typeof trackEvent>[0]["type"]) => { if (scanId) void trackEvent({ scanId, type }); };

  const flowIndex = FLOW.indexOf(step === "product" ? "notice" : step);

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-10">
      <header className="flex items-center justify-between py-5">
        <Wordmark sub="Routine" className="text-[15px]" />
        {flowIndex > 0 && (
          <div className="flex gap-1.5" aria-label={`Step ${flowIndex + 1} of ${FLOW.length}`}>
            {FLOW.map((s, i) => <span key={s} className={cx("h-1.5 w-5 rounded-full", i <= flowIndex ? "bg-ink" : "bg-line-strong")} />)}
          </div>
        )}
      </header>
      {demo && (
        <p className="mb-4 rounded-lg bg-warn-soft px-3 py-2 text-[12px] text-warn">
          Demo environment. Anything you enter is stored as demo data, separate from simulated records, and you can delete it at any time.
        </p>
      )}

      <main key={step} className="fade-in flex-1">
        {step === "welcome" && (
          <section>
            {product && <div className="mx-auto mb-6 w-36"><ProductArt productId={product.id} /></div>}
            <h1 className="font-display text-[40px] leading-[1.05] tracking-tight">
              {product ? <>Get the most from your {product.name}.</> : <>Your hair routine, in about a minute.</>}
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
              Tell us your main hair concern and we will show you how to use your product, step by step. No name or account needed.
            </p>
            <div className="mt-8 rounded-2xl border border-line bg-surface p-5">
              <p className="text-[15px] font-medium">Are you {notice.minimumAge} or older?</p>
              <p className="mt-1 text-[13px] text-ink-2">We do not collect information from anyone under {notice.minimumAge}.</p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <Button size="lg" onClick={() => go("notice")}>Yes, I am</Button>
                <Button size="lg" variant="secondary" onClick={() => go("under18")}>No</Button>
              </div>
            </div>
          </section>
        )}

        {step === "under18" && (
          <section>
            <h1 className="font-display text-[34px] leading-tight">Thanks for scanning.</h1>
            <p className="mt-2 text-[15px] text-ink-2">We don&apos;t collect any information from people under {notice.minimumAge}, so nothing has been saved. Here is how to use the product.</p>
            <PlainInstructions products={products} productId={productId} setProductId={setProductId} />
          </section>
        )}

        {step === "notice" && (
          <section>
            <h1 className="font-display text-[34px] leading-tight">Before we start</h1>
            <p className="mt-2 text-[15px] text-ink-2">A short, plain-language summary of what happens to your answers.</p>
            <div className="mt-5 space-y-4 rounded-2xl border border-line bg-surface p-5 text-[14px]">
              <List title="What we collect" items={notice.collect} />
              <List title="What we don't do" items={notice.dont} />
              <Link href="/privacy" className="inline-block text-[13px] font-medium underline underline-offset-2">Full privacy notice</Link>
            </div>
            <label className="mt-5 flex cursor-pointer gap-3 rounded-2xl border border-line bg-surface p-4 text-[14px] leading-relaxed">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1 size-5 shrink-0 accent-[var(--ink)]" />
              <span>{consent.personalisation}</span>
            </label>
            {!campaign && (
              <div className="mt-5">
                <p className="mb-2 text-[14px] font-medium">Which product do you have?</p>
                <ProductPicker products={products} value={productId} onChange={setProductId} />
              </div>
            )}
            <ErrorLine error={error} />
            <div className="mt-6 space-y-3">
              <Button size="lg" className="w-full" disabled={!agreed || !productId || pending} onClick={begin}>{pending ? "One moment…" : "Continue"}</Button>
              <button className="w-full py-2 text-[14px] text-ink-2 underline underline-offset-2" onClick={() => go("plain")}>
                Just show me how to use it (nothing saved)
              </button>
            </div>
          </section>
        )}

        {step === "plain" && (
          <section>
            <h1 className="font-display text-[34px] leading-tight">How to use it</h1>
            <p className="mt-2 text-[15px] text-ink-2">Nothing has been saved. You can come back and get a personalised routine any time.</p>
            <PlainInstructions products={products} productId={productId} setProductId={setProductId} />
          </section>
        )}

        {step === "concern" && (
          <section>
            <h1 className="font-display text-[34px] leading-tight">What&apos;s your main hair concern?</h1>
            <p className="mt-2 text-[15px] text-ink-2">Pick the one that matters most right now.</p>
            <Chips options={CONCERNS} value={primary} onChange={(c) => { setPrimary(c); if (secondary === c) setSecondary(null); }} />
            <div className="mt-7">
              <p className="text-[14px] font-medium">Anything else? <span className="font-normal text-ink-2">(optional)</span></p>
              <Chips options={CONCERNS.filter((c) => c !== primary)} value={secondary} onChange={(c) => setSecondary(secondary === c ? null : c)} small />
            </div>
            <div className="mt-7">
              <label htmlFor="pin" className="text-[14px] font-medium">Pin code <span className="font-normal text-ink-2">(optional)</span></label>
              <input id="pin" inputMode="numeric" autoComplete="postal-code" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                className="mt-2 h-12 w-full rounded-xl border border-line-strong bg-surface px-4 text-[16px] tracking-widest" placeholder="e.g. 560001" />
              <p className="mt-1.5 text-[12px] text-ink-2">Helps GOAT understand needs by region. Analysts only ever see the broad region, never your pin code.</p>
            </div>
            <ErrorLine error={error} />
            <div className="mt-7 space-y-3">
              <Button size="lg" className="w-full" disabled={pending} onClick={() => submitProfile(false)}>{pending ? "Building your routine…" : "Show my routine"}</Button>
              <button className="w-full py-2 text-[14px] text-ink-2 underline underline-offset-2" disabled={pending} onClick={() => submitProfile(true)}>Skip — show the standard routine</button>
            </div>
          </section>
        )}

        {step === "routine" && routine && (
          <RoutineView routine={routine} onTrack={track} footer={
            <Button size="lg" className="w-full" onClick={() => go("prefs")}>Continue</Button>
          } />
        )}

        {step === "prefs" && (
          <section>
            <h1 className="font-display text-[34px] leading-tight">Would you like a message later?</h1>
            <p className="mt-2 text-[15px] text-ink-2">Both are optional and separate. Leave them unticked if you&apos;d rather not hear from us.</p>
            <div className="mt-5 space-y-3">
              <ConsentBox checked={feedbackCheckIn} onChange={setFeedbackCheckIn} title="Feedback check-in" body={consent.feedbackCheckIn} />
              <ConsentBox checked={marketing} onChange={setMarketing} title="Routine tips & reorder reminder" body={consent.marketingReminders} />
            </div>
            {(feedbackCheckIn || marketing) && (
              <div className="mt-5 rounded-2xl border border-line bg-surface p-4">
                <p className="text-[14px] font-medium">Where should we send it?</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {(["whatsapp", "email"] as const).map((c) => (
                    <button key={c} onClick={() => setChannel(c)} className={cx("h-10 rounded-full border text-[14px]", channel === c ? "border-ink bg-ink text-white" : "border-line-strong")}>
                      {c === "whatsapp" ? "WhatsApp" : "Email"}
                    </button>
                  ))}
                </div>
                <input value={contact} onChange={(e) => setContact(e.target.value)} inputMode={channel === "email" ? "email" : "tel"} autoComplete={channel === "email" ? "email" : "tel"}
                  placeholder={channel === "email" ? "you@example.com" : "+91 98xxx xxxxx"} className="mt-3 h-12 w-full rounded-xl border border-line-strong px-4 text-[16px]" />
                <p className="mt-1.5 text-[12px] text-ink-2">Used only for the messages you ticked. The teams who analyse feedback never see it. Every message has a one-tap stop link.</p>
              </div>
            )}
            <ErrorLine error={error} />
            <div className="mt-6 space-y-3">
              <Button size="lg" className="w-full" disabled={pending || (!feedbackCheckIn && !marketing)} onClick={() => submitPrefs(false)}>{pending ? "Saving…" : "Save my choices"}</Button>
              <Button size="lg" variant="secondary" className="w-full" disabled={pending} onClick={() => submitPrefs(true)}>No messages, thanks</Button>
            </div>
          </section>
        )}

        {step === "done" && (
          <section>
            <h1 className="font-display text-[40px] leading-[1.05]">You&apos;re all set.</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
              {savedPrefs?.any ? "We'll only send the messages you asked for, and you can stop them with one tap." : "We won't message you."} Your routine is saved on this device.
            </p>
            <div className="mt-6 space-y-3">
              {routineId && <LinkRow href={`/routine/${routineId}`} title="Open my routine" sub="Bookmark it for your next wash" />}
              {scanId && <LinkRow href={`/feedback/${scanId}`} title="Share feedback later" sub="Best after 2–3 weeks of use. There's no reward for reviews, good or bad — we want the honest picture." />}
              <LinkRow href="/my" title="My data & choices" sub="See what's stored, change your choices, or delete everything" />
            </div>
          </section>
        )}
      </main>
      <footer className="mt-10 text-center text-[12px] text-ink-3">
        <Link href="/privacy" className="underline underline-offset-2">Privacy</Link> · <Link href="/my" className="underline underline-offset-2">My data</Link>
      </footer>
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <p className="font-medium">{title}</p>
      <ul className="mt-1.5 space-y-1.5 text-ink-2">
        {items.map((i) => <li key={i} className="flex gap-2"><span aria-hidden className="mt-2 size-1 shrink-0 rounded-full bg-ink-3" />{i}</li>)}
      </ul>
    </div>
  );
}

function ErrorLine({ error }: { error: string | null }) {
  return error ? <p role="alert" className="mt-4 rounded-lg bg-bad-soft px-3 py-2 text-[13px] text-bad">{error}</p> : null;
}

function Chips({ options, value, onChange, small }: { options: readonly Concern[]; value: Concern | null; onChange: (c: Concern) => void; small?: boolean }) {
  return (
    <div className="mt-4 flex flex-wrap gap-2" role="radiogroup">
      {options.map((c) => (
        <button key={c} role="radio" aria-checked={value === c} onClick={() => onChange(c)}
          className={cx("rounded-full border transition-colors", small ? "h-9 px-3.5 text-[13px]" : "h-11 px-4 text-[15px]",
            value === c ? "border-ink bg-ink text-white" : "border-line-strong bg-surface hover:border-ink")}>
          {CONCERN_LABEL[c]}
        </button>
      ))}
    </div>
  );
}

function ProductPicker({ products, value, onChange }: { products: JourneyProduct[]; value: string | null; onChange: (id: string) => void }) {
  return (
    <div className="grid grid-cols-1 gap-2">
      {products.map((p) => (
        <button key={p.id} onClick={() => onChange(p.id)} className={cx("flex items-center gap-3 rounded-xl border bg-surface p-3 text-left", value === p.id ? "border-ink" : "border-line")}>
          <span className="w-10 shrink-0"><ProductArt productId={p.id} /></span>
          <span><span className="block text-[14px] font-medium">{p.name}</span><span className="text-[12px] text-ink-2">{p.sizeLabel}</span></span>
        </button>
      ))}
    </div>
  );
}

function PlainInstructions({ products, productId, setProductId }: { products: JourneyProduct[]; productId: string | null; setProductId: (id: string) => void }) {
  const p = products.find((x) => x.id === productId);
  if (!p) return <div className="mt-5"><ProductPicker products={products} value={productId} onChange={setProductId} /></div>;
  return (
    <div className="mt-5 rounded-2xl border border-line bg-surface p-5">
      <p className="text-[13px] uppercase tracking-[0.14em] text-ink-2">{p.name}</p>
      <ol className="mt-3 space-y-2 text-[15px]">{p.content.howToUse.map((s, i) => <li key={i} className="flex gap-3"><span className="font-display text-[20px] leading-none text-accent">{i + 1}</span>{s}</li>)}</ol>
      <p className="mt-4 text-[13px] text-ink-2">{p.content.frequency}</p>
      <ul className="mt-3 space-y-1 text-[12px] text-ink-2">{p.content.cautions.map((c) => <li key={c}>{c}</li>)}</ul>
      {!p.approved && <p className="mt-3 text-[11px] text-ink-3">Placeholder copy pending GOAT approval.</p>}
    </div>
  );
}

function ConsentBox({ checked, onChange, title, body }: { checked: boolean; onChange: (v: boolean) => void; title: string; body: string }) {
  return (
    <label className={cx("flex cursor-pointer gap-3 rounded-2xl border bg-surface p-4", checked ? "border-ink" : "border-line")}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 size-5 shrink-0 accent-[var(--ink)]" />
      <span>
        <span className="block text-[15px] font-medium">{title}</span>
        <span className="mt-1 block text-[13px] leading-relaxed text-ink-2">{body}</span>
      </span>
    </label>
  );
}

function LinkRow({ href, title, sub }: { href: string; title: string; sub: string }) {
  return (
    <Link href={href} className="flex items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-4 hover:border-line-strong">
      <span><span className="block text-[15px] font-medium">{title}</span><span className="mt-0.5 block text-[13px] text-ink-2">{sub}</span></span>
      <span aria-hidden className="text-ink-3">→</span>
    </Link>
  );
}

export function RoutineView({ routine, onTrack, footer }: { routine: Routine; onTrack?: (t: "routine_step_expanded" | "conditioner_info_viewed" | "education_viewed") => void; footer?: ReactNode }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [condOpen, setCondOpen] = useState(routine.conditionerSuggestion?.expandedByDefault ?? false);
  const toggle = (k: string, ev: "routine_step_expanded" | "education_viewed") => {
    if (!open[k]) onTrack?.(ev);
    setOpen((o) => ({ ...o, [k]: !o[k] }));
  };
  return (
    <section>
      <p className="text-[13px] uppercase tracking-[0.14em] text-ink-2">Your routine</p>
      <h1 className="mt-1 font-display text-[36px] leading-[1.05]">{routine.productName}</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{routine.positioning}</p>
      {routine.fitNote && <p className="mt-4 rounded-xl bg-info-soft px-4 py-3 text-[13px] leading-relaxed">{routine.fitNote}</p>}

      <ol className="mt-6 space-y-3">
        {routine.steps.map((s) => (
          <li key={s.order} className="rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-start gap-3">
              <span className="font-display text-[28px] leading-none text-accent">{s.order}</span>
              <div className="flex-1">
                <p className="text-[15px] font-medium">{s.title}</p>
                <p className="text-[13px] text-ink-2">{s.role}</p>
                {open[`s${s.order}`] ? (
                  <ul className="mt-3 space-y-1.5 text-[14px]">{s.instructions.map((x, i) => <li key={i}>• {x}</li>)}<li className="text-ink-2">{s.frequency}</li></ul>
                ) : null}
                <button className="mt-2 text-[13px] font-medium underline underline-offset-2" onClick={() => toggle(`s${s.order}`, "routine_step_expanded")}>
                  {open[`s${s.order}`] ? "Hide steps" : "How to use"}
                </button>
              </div>
            </div>
          </li>
        ))}
      </ol>

      {routine.conditionerSuggestion && (
        <div className="mt-3 rounded-2xl border border-dashed border-line-strong bg-surface/60 p-4">
          <p className="text-[12px] uppercase tracking-[0.12em] text-ink-2">Optional next step</p>
          <p className="mt-1 text-[15px] font-medium">{routine.conditionerSuggestion.title}</p>
          {condOpen ? (
            <ul className="mt-2 space-y-1.5 text-[14px] text-ink-2">{routine.conditionerSuggestion.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
          ) : (
            <button className="mt-2 text-[13px] font-medium underline underline-offset-2" onClick={() => { setCondOpen(true); onTrack?.("conditioner_info_viewed"); }}>
              Why a conditioner?
            </button>
          )}
        </div>
      )}
      {routine.maskNote && <p className="mt-3 text-[13px] text-ink-2">{routine.maskNote}</p>}

      {routine.tips.length > 0 && (
        <div className="mt-6">
          <p className="text-[14px] font-medium">Habits that help</p>
          <div className="mt-2 divide-y divide-line rounded-2xl border border-line bg-surface">
            {routine.tips.map((t, i) => (
              <button key={i} className="block w-full p-4 text-left" onClick={() => toggle(`t${i}`, "education_viewed")}>
                <span className="flex items-center justify-between text-[14px] font-medium">{t.title}<span aria-hidden className="text-ink-3">{open[`t${i}`] ? "−" : "+"}</span></span>
                {open[`t${i}`] && <span className="mt-2 block text-[13px] leading-relaxed text-ink-2">{t.body}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
      <ul className="mt-5 space-y-1 text-[12px] text-ink-3">{routine.cautions.map((c) => <li key={c}>{c}</li>)}</ul>
      {footer && <div className="mt-7">{footer}</div>}
    </section>
  );
}
