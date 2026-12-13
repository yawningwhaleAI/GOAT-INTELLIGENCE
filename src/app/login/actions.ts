"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { verifyPassword } from "@/lib/auth/password";
import { audit, createSession, destroySession, getSession } from "@/lib/auth/session";
import type { Role } from "@/lib/domain";

const Schema = z.object({ email: z.string().trim().toLowerCase().email().max(200), password: z.string().min(1).max(200), next: z.string().max(200).optional() });

export async function login(_: unknown, form: FormData): Promise<{ error: string } | undefined> {
  const p = Schema.safeParse({ email: form.get("email"), password: form.get("password"), next: form.get("next") || undefined });
  if (!p.success) return { error: "Enter your email and password." };
  const db = await getDb();
  const [u] = await db.query<{ id: string; email: string; display_name: string; role: Role; password_hash: string; active: boolean }>(
    "select id, email, display_name, role, password_hash, active from staff_users where email = $1", [p.data.email]);
  if (!u || !u.active || !verifyPassword(p.data.password, u.password_hash)) {
    await audit(null, "login_failed", "staff_session", { email_domain: p.data.email.split("@")[1] });
    return { error: "Email or password is incorrect." };
  }
  const s = { uid: u.id, email: u.email, name: u.display_name, role: u.role };
  await createSession(s);
  await audit(s, "login", "staff_session");
  const next = p.data.next && /^\/dashboard(\/[\w\-/]*)?$/.test(p.data.next) ? p.data.next : "/dashboard";
  redirect(next);
}

export async function logout() {
  const s = await getSession();
  if (s) await audit(s, "logout", "staff_session");
  await destroySession();
  redirect("/login");
}
