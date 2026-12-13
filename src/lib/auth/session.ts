/**
 * Staff sessions: a signed, HttpOnly JWT cookie (HS256 via jose). Role is checked on every
 * server render and server action; the proxy only does an optimistic redirect.
 */
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { can, type Permission, type Role } from "@/lib/domain";
import { getDb } from "@/lib/db";

export const STAFF_COOKIE = "goat_staff";
const MAX_AGE = 8 * 3600;

export type StaffSession = { uid: string; email: string; name: string; role: Role };

let warned = false;
export function sessionSecret() {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return new TextEncoder().encode(s);
  if (process.env.NODE_ENV === "production" && process.env.DATABASE_URL) {
    throw new Error("SESSION_SECRET (32+ chars) is required when connected to a real database.");
  }
  if (!warned) {
    console.warn("[auth] SESSION_SECRET not set — using an insecure demo secret. Never do this with real data.");
    warned = true;
  }
  return new TextEncoder().encode("goat-demo-insecure-session-secret-change-me-0001");
}

export async function createSession(user: StaffSession) {
  const token = await new SignJWT({ ...user })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(sessionSecret());
  (await cookies()).set(STAFF_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: MAX_AGE,
  });
}

export async function destroySession() {
  (await cookies()).delete(STAFF_COOKIE);
}

export async function getSession(): Promise<StaffSession | null> {
  const token = (await cookies()).get(STAFF_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, sessionSecret());
    return { uid: String(payload.uid), email: String(payload.email), name: String(payload.name), role: payload.role as Role };
  } catch {
    return null;
  }
}

/** For pages: redirect to login if signed out; render the 'no access' state if the role lacks permission. */
export async function requireStaff(permission: Permission = "viewAggregates") {
  const s = await getSession();
  if (!s) redirect("/login");
  return { session: s, allowed: can(s.role, permission) };
}

/** For server actions: throw instead of redirecting. */
export async function assertPermission(permission: Permission) {
  const s = await getSession();
  if (!s) throw new Error("Not signed in.");
  if (!can(s.role, permission)) throw new Error(`Your role (${s.role}) cannot do this.`);
  return s;
}

/** Access log for sensitive operations. Never log contact details or feedback text. */
export async function audit(s: StaffSession | null, action: string, resource: string, detail: Record<string, unknown> = {}) {
  const db = await getDb();
  await db.query(
    `insert into access_logs (actor, actor_role, action, resource, detail) values ($1,$2,$3,$4,$5)`,
    [s?.email ?? "anonymous", s?.role ?? "none", action, resource, JSON.stringify(detail)],
  );
}
