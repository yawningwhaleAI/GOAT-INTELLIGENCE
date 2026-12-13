/**
 * Product feedback for one pack. Reachable from the journey's "done" screen (cookie ownership) or from
 * the feedback check-in message (link token). No incentive is offered, and the copy says so.
 */
import Link from "next/link";
import { getDb } from "@/lib/db";
import { feedbackScan } from "@/lib/customer";
import { Wordmark } from "@/components/ui";
import { FeedbackForm } from "./feedback-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Feedback" };

export default async function FeedbackPage({ params, searchParams }: { params: Promise<{ scanId: string }>; searchParams: Promise<{ t?: string }> }) {
  const { scanId } = await params;
  const { t } = await searchParams;
  const scan = await feedbackScan(scanId, t ?? null);
  const db = await getDb();
  const [product] = scan ? await db.query<{ name: string }>("select name from products where id = $1", [scan.product_id]) : [];
  const [done] = scan ? await db.query("select 1 from feedback where scan_id = $1", [scan.id]) : [];
  return (
    <div className="mx-auto max-w-md px-5 pb-12 pt-5">
      <Wordmark sub="Feedback" className="text-[15px]" />
      {!scan ? (
        <section className="mt-8">
          <h1 className="font-display text-[34px] leading-tight">We couldn&apos;t find this pack</h1>
          <p className="mt-2 text-[15px] text-ink-2">Open the link from the same phone you scanned on, or use the link in your check-in message.</p>
        </section>
      ) : done ? (
        <section className="mt-8">
          <h1 className="font-display text-[34px] leading-tight">Thanks — we already have your feedback</h1>
          <p className="mt-2 text-[15px] text-ink-2">You can see what you sent on <Link className="underline" href="/my">My data</Link>.</p>
        </section>
      ) : (
        <>
          <h1 className="mt-8 font-display text-[34px] leading-tight">How is {product?.name ?? "it"} working for you?</h1>
          <p className="mt-2 text-[14px] leading-relaxed text-ink-2">
            Every question is optional. Honest answers help most, including negative ones. There is no reward or discount for reviewing, so
            nothing depends on what you say. Please don&apos;t include your name, phone number or health details in the text boxes.
          </p>
          <FeedbackForm scanId={scan.id} token={t ?? null} />
        </>
      )}
    </div>
  );
}
