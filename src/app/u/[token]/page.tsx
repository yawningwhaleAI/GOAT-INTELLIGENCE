/**
 * One-tap stop link included in every message. The page needs one tap on "Stop" (a POST), so link
 * previews and mail scanners that open URLs cannot withdraw consent on someone's behalf.
 */
import Link from "next/link";
import { getDb } from "@/lib/db";
import { messageByToken } from "@/lib/reminders";
import { Wordmark } from "@/components/ui";
import { StopButton } from "./stop-button";

export const dynamic = "force-dynamic";

export default async function Unsubscribe({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const m = await messageByToken(db, token);
  const type = m?.kind === "reorder_reminder" ? "marketing_reminders" : "follow_up_reminders";
  const [active] = m
    ? await db.query(
        `select 1 from consent_records where customer_id = $1 and consent_type = $2 and consent_status = 'granted' and withdrawal_timestamp is null`,
        [m.customer_id, type])
    : [];
  const what = type === "marketing_reminders" ? "routine tips and reorder reminders" : "the feedback check-in";
  return (
    <div className="mx-auto max-w-md px-5 py-8">
      <Wordmark sub="Messages" className="text-[15px]" />
      <h1 className="mt-8 font-display text-[34px] leading-tight">{m ? `Stop ${what}?` : "This link has expired"}</h1>
      {m ? (
        active ? (
          <>
            <p className="mt-2 text-[15px] text-ink-2">You won&apos;t receive any more of these messages. If no other messages are switched on, we delete your contact details.</p>
            <StopButton token={token} />
          </>
        ) : (
          <p className="mt-2 text-[15px] text-ink-2">These messages are already switched off. Nothing more will be sent.</p>
        )
      ) : (
        <p className="mt-2 text-[15px] text-ink-2">We couldn&apos;t find this message. You can manage your choices on <Link href="/my" className="underline">My data</Link>.</p>
      )}
    </div>
  );
}
