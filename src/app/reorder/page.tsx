/**
 * Landing for a reorder-reminder click when GOAT has not configured the campaign's listing URL.
 * Platform rule: a reminder points back to the SAME store the pack was bought from, never to D2C.
 */
import Link from "next/link";
import { getDb } from "@/lib/db";
import { messageByToken } from "@/lib/reminders";
import { CHANNEL_LABEL } from "@/lib/domain";
import { Wordmark } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Reorder({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await searchParams;
  const db = await getDb();
  const m = t ? await messageByToken(db, t) : null;
  const [info] = m?.scan_id
    ? await db.query<{ name: string; channel: string }>(
        `select p.name, coalesce(q.channel, 'other') as channel from qr_scans s join products p on p.id = s.product_id
           left join qr_campaigns q on q.id = s.campaign_id where s.id = $1`, [m.scan_id])
    : [];
  const store = info ? CHANNEL_LABEL[info.channel] ?? "the store you bought from" : "the store you bought from";
  return (
    <div className="mx-auto max-w-md px-5 py-8">
      <Wordmark sub="Reorder" className="text-[15px]" />
      <h1 className="mt-8 font-display text-[34px] leading-tight">{info ? `Running low on ${info.name}?` : "Running low?"}</h1>
      <p className="mt-2 text-[15px] text-ink-2">Search for it on {store}, where you bought it last time.</p>
      <p className="mt-6 rounded-xl bg-warn-soft px-4 py-3 text-[13px] text-warn">
        Demo note: in production this link opens the same product listing on {store}. GOAT sets that listing link per QR campaign; none is configured here.
      </p>
      <p className="mt-6 text-[13px] text-ink-2">
        {m && <><Link className="underline" href={`/u/${t}`}>Stop reorder reminders</Link> · </>}<Link className="underline" href="/my">My data</Link>
      </p>
    </div>
  );
}
