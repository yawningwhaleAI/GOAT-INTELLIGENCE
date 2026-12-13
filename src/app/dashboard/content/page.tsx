import { getDb } from "@/lib/db";
import { can } from "@/lib/domain";
import type { ProductContent } from "@/content/catalog";
import { Badge, Button, Note, PageHeader, fmtDate } from "@/components/ui";
import { loadView, type SP } from "../view";
import { Field, Flash, NoAccess, Section, Tabs, inputCls } from "../parts";
import { saveContent } from "./actions";

export const metadata = { title: "Routine content" };
const area = `${inputCls} h-auto min-h-[90px] py-2`;

export default async function Content({ searchParams }: { searchParams: Promise<SP> }) {
  const { sp, session } = await loadView(searchParams);
  if (!can(session.role, "manageContent")) return <NoAccess what="Routine content is edited by admins." />;
  const db = await getDb();
  const products = await db.query<{ id: string; name: string; content: ProductContent; content_version: number; content_status: string; content_updated_at: string; content_updated_by: string | null }>(
    "select id, name, content, content_version, content_status, content_updated_at, content_updated_by from products order by name");
  const sel = products.find((p) => p.id === sp.product) ?? products[0];
  const history = await db.query<{ version: number; status: string; changed_by: string | null; changed_at: string }>(
    "select version, status, changed_by, changed_at from product_content_history where product_id = $1 order by version desc limit 20", [sel.id]);
  const c = sel.content;
  return (
    <>
      <PageHeader title="Routine content" description="Everything a customer reads in the routine comes from here. Wording is checked for efficacy, medical and guarantee claims before saving. Mark content approved only after GOAT's brand and regulatory review." />
      <Flash sp={sp} />
      <div className="mb-4"><Tabs sp={sp} param="product" path="/dashboard/content" options={products.map((p) => ({ value: p.id, label: p.name }))} /></div>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Section title={sel.name} subtitle={`Version ${sel.content_version} · updated ${fmtDate(sel.content_updated_at)} by ${sel.content_updated_by ?? "seed"}`}
          right={<Badge tone={sel.content_status === "approved" ? "good" : "warn"}>{sel.content_status === "approved" ? "Approved" : "Placeholder, pending approval"}</Badge>}>
          <form action={saveContent} className="space-y-3">
            <input type="hidden" name="product_id" value={sel.id} />
            <Field label="Positioning line"><input name="positioning" defaultValue={c.positioning} className={inputCls} /></Field>
            <Field label="Role in the routine"><input name="routineRole" defaultValue={c.routineRole} className={inputCls} /></Field>
            <Field label="How to use (one step per line)"><textarea name="howToUse" defaultValue={c.howToUse.join("\n")} className={area} /></Field>
            <Field label="How often"><input name="frequency" defaultValue={c.frequency} className={inputCls} /></Field>
            <Field label="Cautions (one per line)"><textarea name="cautions" defaultValue={c.cautions.join("\n")} className={area} /></Field>
            <Field label="Status"><select name="status" defaultValue={sel.content_status} className={inputCls}><option value="placeholder_pending_approval">Placeholder, pending approval</option><option value="approved">Approved by brand / regulatory</option></select></Field>
            <Button size="sm">Save new version</Button>
          </form>
        </Section>
        <div className="space-y-4">
          <Section title="Version history">
            <ol className="space-y-1.5 text-[12px]">{history.map((h) => <li key={h.version} className="flex justify-between gap-2"><span>v{h.version} · {h.status === "approved" ? "approved" : "pending"}</span><span className="text-ink-2">{h.changed_by ?? "seed"} · {fmtDate(h.changed_at)}</span></li>)}
              {!history.length && <li className="text-ink-2">Only the seeded version.</li>}</ol>
          </Section>
          <Note>Every routine a customer sees is stored as a snapshot with its content version, so feedback can always be tied to the exact words shown.</Note>
        </div>
      </div>
    </>
  );
}
