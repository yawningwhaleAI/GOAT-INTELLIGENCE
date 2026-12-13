/** Entry page: demo QR codes for the customer journey, and the way into the staff dashboard. */
import Link from "next/link";
import { getDb } from "@/lib/db";
import { runtimeMode } from "@/lib/mode";
import { CHANNEL_LABEL } from "@/lib/domain";
import { ButtonLink, Wordmark } from "@/components/ui";
import { ProductArt } from "@/components/product-art";

export const dynamic = "force-dynamic";

export default async function Home() {
  const mode = runtimeMode();
  const db = await getDb();
  const campaigns = await db.query<{ id: string; product_id: string; channel: string; name: string; bundle: string | null }>(
    `select q.id, q.product_id, q.channel, p.name, q.bundle from qr_campaigns q join products p on p.id = q.product_id
      where q.active order by q.channel = 'goat_website' desc, q.channel, q.id`);
  return (
    <div className="mx-auto max-w-5xl px-6 pb-16 pt-8">
      <header className="flex items-center justify-between">
        <Wordmark sub="Repair Intelligence" className="text-[17px]" />
        <ButtonLink href="/login" variant="secondary" size="sm">Staff sign-in</ButtonLink>
      </header>
      {mode.dataMode === "demo" && (
        <p className="mt-6 rounded-xl bg-warn-soft px-4 py-3 text-[13px] text-warn">
          DEMO DATA — SIMULATED CUSTOMER RECORDS. The dashboard runs on synthetic records. Anything you enter below is stored separately as demo entries and can be deleted from &ldquo;My data&rdquo;. No messages are sent.
        </p>
      )}
      <section className="mt-10 grid gap-10 md:grid-cols-[1.1fr_1fr]">
        <div>
          <h1 className="font-display text-[52px] leading-[1.02] tracking-tight">Turn customer interactions into evidence-backed growth decisions.</h1>
          <p className="mt-4 max-w-lg text-[16px] leading-relaxed text-ink-2">
            Each GOAT pack carries a QR code. Scanning it gives the customer a routine for their hair concern. With their consent, GOAT learns which concerns
            buy which products, what customers say after a few weeks, and, through a randomised holdout, whether reminders change repeat purchase.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <ButtonLink href="/q/zep-brs" size="lg">Try the QR journey</ButtonLink>
            <ButtonLink href="/dashboard" variant="secondary" size="lg">Open the dashboard</ButtonLink>
          </div>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5">
          <p className="text-[12px] uppercase tracking-[0.14em] text-ink-2">Demo QR codes</p>
          <p className="mt-1 text-[13px] text-ink-2">Each link is what a printed code opens. The code identifies the product and the stock&apos;s channel; it is not proof of purchase.</p>
          <ul className="mt-3 divide-y divide-line">
            {campaigns.map((c) => (
              <li key={c.id}>
                <Link href={`/q/${c.id}`} className="flex items-center gap-3 py-2.5 hover:bg-black/[0.02]">
                  <span className="w-8 shrink-0"><ProductArt productId={c.product_id} /></span>
                  <span className="flex-1 text-[14px]">{c.name}{c.bundle && <span className="text-ink-2"> · in Repair Duo</span>}</span>
                  <span className="text-[12px] text-ink-2">{CHANNEL_LABEL[c.channel] ?? c.channel}</span>
                  <span className="font-mono text-[11px] text-ink-3">/q/{c.id}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <footer className="mt-16 flex gap-4 text-[12px] text-ink-3">
        <Link className="underline" href="/privacy">Privacy notice</Link>
        <Link className="underline" href="/my">My data</Link>
        <span>Data: {mode.dataMode === "demo" ? "demo (synthetic)" : "live"} · DB: {mode.database} · AI: {mode.ai === "claude" ? "Claude" : "rules fallback (no API key)"} · Messaging: not connected</span>
      </footer>
    </div>
  );
}
