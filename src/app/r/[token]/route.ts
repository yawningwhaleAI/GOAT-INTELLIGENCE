/**
 * Tracked link inside a check-in or reminder message. Records the click (an INTENT signal, never a
 * purchase) and forwards:
 *  - reorder reminder -> the same platform listing the QR campaign came from (platform rule: never D2C
 *    for quick-commerce stock). If GOAT has not configured that listing URL, a neutral page explains it.
 *  - feedback check-in -> the feedback form for that pack (the token proves which pack).
 */
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { messageByToken, recordClick } from "@/lib/reminders";

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const m = await messageByToken(db, token);
  const to = (path: string) => NextResponse.redirect(new URL(path, req.url), 302);
  if (!m) return to("/");
  // Counts every GET; first_clicked_at keeps the first. HEAD (link previews) is answered below without counting.
  await recordClick(db, m.id);
  if (m.kind === "feedback_check_in" && m.scan_id) return to(`/feedback/${m.scan_id}?t=${encodeURIComponent(token)}`);
  if (m.kind === "reorder_reminder") {
    if (m.listing_url && /^https:\/\//.test(m.listing_url)) return NextResponse.redirect(m.listing_url, 302);
    return to(`/reorder?t=${encodeURIComponent(token)}`);
  }
  return to("/my");
}

/** Link previews (WhatsApp, mail scanners) send HEAD: answer without counting a click. */
export async function HEAD() {
  return new NextResponse(null, { status: 200 });
}
