/**
 * "My data & choices": what is stored for this device, one-tap withdrawal per message consent,
 * JSON export, and self-service deletion. No login: the anonymous cookie is the key.
 */
import Link from "next/link";
import { getDb } from "@/lib/db";
import { currentCustomer } from "@/lib/customer";
import { CONCERN_LABEL, REGION_LABEL, regionFromPin, type Concern } from "@/lib/domain";
import { CONSENT_LABEL, type ConsentType } from "@/content/privacy";
import { runtimeMode } from "@/lib/mode";
import { Wordmark, fmtDate } from "@/components/ui";
import { DeleteMyData, WithdrawButton } from "./controls";

export const dynamic = "force-dynamic";
export const metadata = { title: "My data" };

type ConsentRow = { consent_type: ConsentType; consent_status: string; consent_timestamp: string; withdrawal_timestamp: string | null };

export default async function MyData({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const { deleted } = await searchParams;
  const c = await currentCustomer();
  const shell = (body: React.ReactNode) => (
    <div className="mx-auto max-w-md px-5 pb-12 pt-5">
      <Wordmark sub="My data" className="text-[15px]" />
      {body}
      <p className="mt-10 text-center text-[12px] text-ink-3"><Link className="underline" href="/privacy">Privacy notice</Link></p>
    </div>
  );
  if (!c && deleted && /^[0-9A-F]{8}$/.test(deleted))
    return shell(
      <section className="mt-8" role="status">
        <h1 className="font-display text-[34px] leading-tight">Deleted.</h1>
        <p className="mt-2 text-[15px] text-ink-2">
          Everything linked to this device has been erased. Reference <span className="font-mono">{deleted}</span>: quote it if you contact GOAT about this
          request. GOAT keeps only the reference, the date, and how many records were removed.
        </p>
      </section>,
    );
  if (!c)
    return shell(
      <section className="mt-8">
        <h1 className="font-display text-[34px] leading-tight">Nothing is stored for this device</h1>
        <p className="mt-2 text-[15px] text-ink-2">We only keep data after you confirm you are 18+ and agree to the notice in the QR journey.</p>
      </section>,
    );

  const db = await getDb();
  const [profile] = await db.query<{ primary_concern: Concern | null; secondary_concern: Concern | null; pin_code: string | null }>(
    "select primary_concern, secondary_concern, pin_code from customer_profiles where customer_id = $1", [c.id]);
  const scans = await db.query<{ scanned_at: string; name: string }>(
    "select s.scanned_at, p.name from qr_scans s join products p on p.id = s.product_id where s.customer_id = $1 order by s.scanned_at desc", [c.id]);
  const routines = await db.query<{ id: string; product_id: string; created_at: string }>(
    "select id, product_id, created_at from routines where customer_id = $1 order by created_at desc", [c.id]);
  const [fb] = await db.query<{ n: number }>("select count(*)::int as n from feedback where customer_id = $1", [c.id]);
  const [contact] = await db.query<{ email: string | null; phone: string | null; preferred_channel: string | null }>(
    "select email, phone, preferred_channel from customer_contacts where customer_id = $1", [c.id]);
  const consents = await db.query<ConsentRow>(
    `select distinct on (consent_type) consent_type, consent_status, consent_timestamp, withdrawal_timestamp
       from consent_records where customer_id = $1 order by consent_type, consent_timestamp desc`, [c.id]);
  const messages = await db.query<{ kind: string; due_at: string; status: string; status_reason: string | null; link_token: string }>(
    "select kind, due_at, status, status_reason, link_token from reminder_messages where customer_id = $1 order by due_at", [c.id]);
  const demo = runtimeMode().dataMode === "demo";
  const active = (t: ConsentType) => consents.some((r) => r.consent_type === t && r.consent_status === "granted" && !r.withdrawal_timestamp);
  const region = regionFromPin(profile?.pin_code);

  return shell(
    <>
      <h1 className="mt-8 font-display text-[34px] leading-tight">Your data &amp; choices</h1>
      <p className="mt-2 text-[14px] text-ink-2">Stored against a random identifier on this device since {fmtDate(c.created_at)}. Not linked to your name.
        Your reference: <span className="font-mono text-ink">{c.anonymous_id.slice(0, 8).toUpperCase()}</span> (quote it if you contact GOAT about your data).</p>

      <Section title="What we have">
        <Row k="Main concern" v={profile?.primary_concern ? CONCERN_LABEL[profile.primary_concern] : "Not given"} />
        <Row k="Second concern" v={profile?.secondary_concern ? CONCERN_LABEL[profile.secondary_concern] : "Not given"} />
        <Row k="Pin code" v={profile?.pin_code ? `${profile.pin_code} (analysts see only: ${region ? REGION_LABEL[region] : "—"})` : "Not given"} />
        <Row k="Packs scanned" v={scans.length ? scans.map((s) => `${s.name} (${fmtDate(s.scanned_at)})`).join(", ") : "None"} />
        <Row k="Feedback sent" v={`${fb?.n ?? 0}`} />
        <Row k="Contact" v={contact ? `${contact.preferred_channel === "email" ? contact.email : contact.phone} — used only for messages you asked for` : "None stored"} />
        {routines.length > 0 && (
          <p className="pt-2 text-[13px]">{routines.map((r, i) => <span key={r.id}>{i > 0 && " · "}<Link className="underline" href={`/routine/${r.id}`}>Routine from {fmtDate(r.created_at)}</Link></span>)}</p>
        )}
      </Section>

      <Section title="Your choices">
        {(["personalisation", "follow_up_reminders", "marketing_reminders"] as ConsentType[]).map((t) => {
          const r = consents.find((x) => x.consent_type === t);
          const on = active(t);
          return (
            <div key={t} className="flex items-center justify-between gap-3 py-2">
              <div>
                <p className="text-[14px] font-medium">{CONSENT_LABEL[t]}</p>
                <p className="text-[12px] text-ink-2">
                  {!r ? "Not asked" : on ? `On since ${fmtDate(r.consent_timestamp)}` : r.withdrawal_timestamp ? `Switched off ${fmtDate(r.withdrawal_timestamp)}` : "Declined"}
                </p>
              </div>
              {on && t !== "personalisation" && <WithdrawButton type={t as "follow_up_reminders" | "marketing_reminders"} />}
              {on && t === "personalisation" && <span className="text-[12px] text-ink-3">Withdraw by deleting below</span>}
            </div>
          );
        })}
      </Section>

      {messages.length > 0 && (
        <Section title="Messages">
          {messages.map((m) => (
            <div key={m.link_token} className="py-2 text-[13px]">
              <p className="font-medium">{m.kind === "reorder_reminder" ? "Reorder reminder" : "Feedback check-in"} · {fmtDate(m.due_at)}</p>
              <p className="text-ink-2">{m.status === "scheduled" ? (m.status_reason ?? "Scheduled") : m.status}{m.status === "cancelled" && m.status_reason ? ` (${m.status_reason})` : ""}</p>
              {demo && m.status !== "cancelled" && (
                <p className="mt-1 text-[12px] text-ink-3">
                  Demo preview (no message is actually sent): <Link className="underline" href={`/r/${m.link_token}`}>open link</Link> · <Link className="underline" href={`/u/${m.link_token}`}>stop link</Link>
                </p>
              )}
            </div>
          ))}
        </Section>
      )}

      <Section title="Take it with you, or delete it">
        <a href="/my/export" className="block py-2 text-[14px] font-medium underline underline-offset-2">Download my data (JSON)</a>
        <DeleteMyData />
      </Section>
    </>,
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-[12px] uppercase tracking-[0.14em] text-ink-2">{title}</h2>
      <div className="mt-2 divide-y divide-line">{children}</div>
    </section>
  );
}
function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between gap-4 py-2 text-[14px]"><span className="text-ink-2">{k}</span><span className="text-right">{v}</span></div>;
}
