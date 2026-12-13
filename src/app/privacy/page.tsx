/** Plain-language privacy notice, the exact consent texts, and the retention settings currently in force. */
import Link from "next/link";
import { getDb } from "@/lib/db";
import { CONSENT_LABEL, CONSENT_TEXTS, CURRENT_CONSENT, PRIVACY_NOTICE } from "@/content/privacy";
import { Wordmark, fmtDate } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Privacy" };

const CATEGORY_LABEL: Record<string, string> = {
  contact_details: "Email / WhatsApp number",
  free_text_feedback: "Written feedback",
  journey_records: "Concern, pin code, scans and routines",
  engagement_events: "Usage events (e.g. opened a routine step)",
  reminder_messages: "Message delivery records",
  access_logs: "Staff access logs",
};
const FROM_LABEL: Record<string, string> = { last_activity: "your last activity", consent_withdrawal: "you switch off all messages", creation: "it was created" };

export default async function Privacy() {
  const db = await getDb();
  const policies = await db.query<{ data_category: string; retention_days: number; measured_from: string; action: string; active: boolean }>(
    "select data_category, retention_days, measured_from, action, active from retention_policies order by data_category");
  const current = new Set<string>(Object.values(CURRENT_CONSENT));
  return (
    <div className="mx-auto max-w-2xl px-5 pb-16 pt-5">
      <Wordmark sub="Privacy" className="text-[15px]" />
      <h1 className="mt-8 font-display text-[40px] leading-tight">How GOAT uses your QR answers</h1>
      <p className="mt-2 text-[13px] text-ink-2">Last updated {fmtDate(PRIVACY_NOTICE.lastUpdated)}. This notice is a product draft awaiting review by GOAT&apos;s legal counsel; it is not a statement of legal compliance.</p>

      <Block title="Who is responsible">
        <p>{PRIVACY_NOTICE.controllerName}. Questions or complaints: {PRIVACY_NOTICE.grievanceOfficer}, {PRIVACY_NOTICE.contactEmail}.</p>
      </Block>
      <Block title="What we collect">
        <ul className="list-disc space-y-1 pl-5">{PRIVACY_NOTICE.whatWeCollect.map((x) => <li key={x}>{x}</li>)}</ul>
      </Block>
      <Block title="What we don't do">
        <ul className="list-disc space-y-1 pl-5">{PRIVACY_NOTICE.whatWeDoNotDo.map((x) => <li key={x}>{x}</li>)}</ul>
      </Block>
      <Block title="Your choices">
        <p>Each choice is separate and starts unticked. Personalisation is needed to show you a routine; you can instead view plain usage instructions with nothing saved. Messages are optional, and every message has a one-tap stop link. On <Link className="underline" href="/my">My data</Link> you can see what is stored, switch messages off, download everything, or delete it all.</p>
      </Block>
      <Block title="The exact wording you agree to">
        <div className="space-y-3">
          {CONSENT_TEXTS.filter((t) => current.has(t.version)).map((t) => (
            <div key={t.version} className="rounded-xl border border-line bg-surface p-4">
              <p className="text-[13px] font-medium">{CONSENT_LABEL[t.consentType]} <span className="font-normal text-ink-3">· version {t.version}</span></p>
              <p className="mt-1 text-ink-2">{t.body}</p>
            </div>
          ))}
        </div>
      </Block>
      <Block title="How long we keep it">
        <p className="mb-3">{PRIVACY_NOTICE.retention}</p>
        <table className="w-full text-left text-[13px]">
          <thead className="text-ink-2"><tr><th className="py-1 font-medium">Data</th><th className="py-1 font-medium">Kept for</th><th className="py-1 font-medium">Then</th></tr></thead>
          <tbody className="divide-y divide-line">
            {policies.filter((p) => p.active).map((p) => (
              <tr key={p.data_category}>
                <td className="py-2 pr-3">{CATEGORY_LABEL[p.data_category] ?? p.data_category}</td>
                <td className="py-2 pr-3">{p.retention_days} days after {FROM_LABEL[p.measured_from]}</td>
                <td className="py-2">{p.action === "anonymise" ? "Anonymised" : "Deleted"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Block>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8 text-[15px] leading-relaxed">
      <h2 className="mb-2 text-[12px] uppercase tracking-[0.14em] text-ink-2">{title}</h2>
      {children}
    </section>
  );
}
