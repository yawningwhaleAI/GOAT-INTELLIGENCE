/** Download everything stored for this device's anonymous customer, as JSON. */
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { currentCustomer } from "@/lib/customer";
import { exportCustomer } from "@/lib/privacy-ops";

export async function GET() {
  const c = await currentCustomer();
  if (!c) return NextResponse.json({ note: "Nothing is stored for this device." }, { status: 404 });
  const data = await exportCustomer(await getDb(), c.id);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="goat-my-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "cache-control": "no-store",
    },
  });
}
