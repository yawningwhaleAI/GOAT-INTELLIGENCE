/**
 * Create or update a staff account (live databases are not seeded with demo users).
 *   STAFF_PASSWORD='…' npm run staff:create -- someone@goat.example admin "Display Name"
 * The password is read from STAFF_PASSWORD, never from the command line, so it stays out of shell history.
 */
import { getDb } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";

async function main() {
  const [email, role, ...nameParts] = process.argv.slice(2);
  const name = nameParts.join(" ") || email;
  const pw = process.env.STAFF_PASSWORD ?? "";
  if (!email || !/^[^@\s]+@[^@\s]+$/.test(email) || !["admin", "analyst", "viewer"].includes(role)) {
    console.error("Usage: STAFF_PASSWORD=… npm run staff:create -- <email> <admin|analyst|viewer> [display name]");
    process.exit(1);
  }
  if (pw.length < 12) {
    console.error("STAFF_PASSWORD must be at least 12 characters.");
    process.exit(1);
  }
  const db = await getDb();
  await db.query(
    `insert into staff_users (email, display_name, role, password_hash) values ($1,$2,$3,$4)
     on conflict (email) do update set display_name = excluded.display_name, role = excluded.role, password_hash = excluded.password_hash, active = true`,
    [email.toLowerCase(), name, role, hashPassword(pw)],
  );
  console.log(`Staff account ready: ${email.toLowerCase()} (${role}) on ${db.driver}.`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
