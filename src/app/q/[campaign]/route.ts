/** Printed QR codes point here: /q/<campaign-id>. A scan is NOT recorded until the customer opts in. */
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(req: NextRequest, { params }: { params: Promise<{ campaign: string }> }) {
  const { campaign } = await params;
  const db = await getDb();
  const ok = /^[a-z0-9-]{2,40}$/.test(campaign) && (await db.query("select 1 from qr_campaigns where id = $1 and active", [campaign])).length > 0;
  const url = new URL(ok ? `/journey?c=${encodeURIComponent(campaign)}` : "/journey", req.nextUrl.origin);
  return NextResponse.redirect(url, 302);
}
