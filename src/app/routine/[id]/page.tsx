/** A saved routine, viewable only from the device that created it (anonymous cookie). */
import Link from "next/link";
import { getDb } from "@/lib/db";
import { currentCustomer } from "@/lib/customer";
import type { Routine } from "@/lib/routine";
import { Wordmark } from "@/components/ui";
import { RoutineView } from "@/app/journey/journey";

export const dynamic = "force-dynamic";
export const metadata = { title: "My routine" };

export default async function RoutinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await currentCustomer();
  const db = await getDb();
  const [r] = c && /^[0-9a-f-]{36}$/i.test(id)
    ? await db.query<{ routine_content: Routine; scan_id: string | null }>("select routine_content, scan_id from routines where id = $1 and customer_id = $2", [id, c.id])
    : [];
  return (
    <div className="mx-auto max-w-md px-5 pb-12 pt-5">
      <Wordmark sub="Routine" className="text-[15px]" />
      <div className="mt-6">
        {r ? (
          <RoutineView routine={r.routine_content} footer={r.scan_id ? (
            <Link href={`/feedback/${r.scan_id}`} className="block rounded-2xl border border-line bg-surface p-4 text-[15px] font-medium">Share feedback on this pack →</Link>
          ) : null} />
        ) : (
          <>
            <h1 className="font-display text-[34px] leading-tight">Routine not found on this device</h1>
            <p className="mt-2 text-[15px] text-ink-2">Routines are saved on the phone you scanned with. Scan the QR code on your pack again to get a new one.</p>
          </>
        )}
      </div>
      <p className="mt-8 text-center text-[12px] text-ink-3"><Link className="underline" href="/my">My data</Link> · <Link className="underline" href="/privacy">Privacy</Link></p>
    </div>
  );
}
