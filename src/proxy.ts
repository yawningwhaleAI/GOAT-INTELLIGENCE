/**
 * Optimistic gate for staff pages: no staff cookie -> /login. The real check (signature, expiry, role)
 * happens in every dashboard render and server action via requireStaff / assertPermission.
 */
import { NextResponse, type NextRequest } from "next/server";

export function proxy(req: NextRequest) {
  if (!req.cookies.get("goat_staff")?.value) {
    const url = new URL("/login", req.url);
    url.searchParams.set("next", req.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/dashboard/:path*"] };
