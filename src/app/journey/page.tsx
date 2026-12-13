import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { CONSENT_TEXTS, CURRENT_CONSENT, PRIVACY_NOTICE } from "@/content/privacy";
import type { ProductContent } from "@/content/catalog";
import { CHANNEL_LABEL } from "@/lib/domain";
import { runtimeMode } from "@/lib/mode";
import { Journey, type JourneyProduct } from "./journey";

export const metadata: Metadata = { title: "Your routine" };

export default async function JourneyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const c = typeof sp.c === "string" ? sp.c : null;
  const db = await getDb();
  const products = await db.query<{ id: string; name: string; category: string; size_label: string; content: ProductContent; content_status: string }>(
    "select id, name, category, size_label, content, content_status from products where active order by mrp_inr",
  );
  const [campaign] = c
    ? await db.query<{ id: string; product_id: string; channel: string; bundle: string | null }>("select id, product_id, channel, bundle from qr_campaigns where id = $1 and active", [c])
    : [];
  const text = (v: string) => CONSENT_TEXTS.find((x) => x.version === v)!.body;
  return (
    <Journey
      campaign={campaign ? { id: campaign.id, productId: campaign.product_id, channelLabel: CHANNEL_LABEL[campaign.channel] ?? campaign.channel } : null}
      products={products.map((p): JourneyProduct => ({ id: p.id, name: p.name, category: p.category, sizeLabel: p.size_label, content: p.content, approved: p.content_status === "approved" }))}
      consent={{
        personalisation: text(CURRENT_CONSENT.personalisation),
        feedbackCheckIn: text(CURRENT_CONSENT.follow_up_reminders),
        marketingReminders: text(CURRENT_CONSENT.marketing_reminders),
      }}
      notice={{ collect: PRIVACY_NOTICE.whatWeCollect, dont: PRIVACY_NOTICE.whatWeDoNotDo, minimumAge: PRIVACY_NOTICE.minimumAge }}
      demo={runtimeMode().dataMode === "demo"}
    />
  );
}
