/**
 * Integration tests on the real schema (embedded PGlite, in memory, seeded with the synthetic dataset).
 * Covers the guarantees the red-team review asked for: holdout integrity, consent withdrawal,
 * erasure, staged measurement and claim-safe insights.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db";
import { getDb } from "@/lib/db";
import { loadFacts, type Facts } from "@/lib/analytics/data";
import { holdoutReadout, loadMeasurement, measurementLadder, type MeasurementData } from "@/lib/analytics/measurement";
import { applyFilters } from "@/lib/analytics/filters";
import { computeFindings } from "@/lib/ai/findings";
import { narrativeFor } from "@/lib/ai/narrative-rules";
import { checkNarrative } from "@/lib/ai/insights";
import { PROGRAMME_ID, withdrawConsent } from "@/lib/reminders";
import { eraseCustomer, exportCustomer } from "@/lib/privacy-ops";
import { retentionDryRun } from "@/lib/retention";

let db: Db;
let facts: Facts;
let m: MeasurementData;

beforeAll(async () => {
  db = await getDb();
  facts = await loadFacts(db);
  m = await loadMeasurement(db);
});

describe("schema guarantees", () => {
  it("rejects a reorder reminder for a holdout-arm assignment", async () => {
    const [h] = await db.query<{ id: string; customer_id: string }>(
      "select id, customer_id from reminder_assignments where arm = 'holdout' limit 1");
    expect(h).toBeTruthy();
    // Labelled as the reminder arm: no (id, 'reminder') assignment exists -> foreign key violation.
    await expect(db.query(
      `insert into reminder_messages (kind, customer_id, assignment_id, arm, sequence, due_at, link_token, data_source)
       values ('reorder_reminder', $1, $2, 'reminder', 1, now(), 'test-token-holdout-1', 'synthetic')`, [h.customer_id, h.id],
    )).rejects.toThrow();
    // Labelled honestly as holdout: the arm check refuses it.
    await expect(db.query(
      `insert into reminder_messages (kind, customer_id, assignment_id, arm, sequence, due_at, link_token, data_source)
       values ('reorder_reminder', $1, $2, 'holdout', 1, now(), 'test-token-holdout-2', 'synthetic')`, [h.customer_id, h.id],
    )).rejects.toThrow();
  });

  it("no holdout customer has any reorder reminder", async () => {
    const [r] = await db.query<{ n: number }>(
      `select count(*)::int as n from reminder_messages msg join reminder_assignments a on a.id = msg.assignment_id where a.arm = 'holdout'`);
    expect(r.n).toBe(0);
  });

  it("every assignment comes from a customer who granted marketing consent", async () => {
    const [r] = await db.query<{ n: number }>(
      `select count(*)::int as n from reminder_assignments a where not exists (
         select 1 from consent_records c where c.customer_id = a.customer_id and c.consent_type = 'marketing_reminders' and c.consent_status = 'granted')`);
    expect(r.n).toBe(0);
  });

  it("analytics views expose no contact details", async () => {
    const cols = await db.query<{ table_name: string; column_name: string }>(
      `select table_name, column_name from information_schema.columns where table_name like 'v\_%'`);
    expect(cols.length).toBeGreaterThan(0);
    expect(cols.filter((c) => /email|phone|contact|whatsapp/i.test(c.column_name))).toEqual([]);
  });
});

describe("measurement ladder", () => {
  it("keeps behaviour and incrementality unavailable without verified order data", () => {
    const { levels } = measurementLadder(facts, { ...m, orderReports: [] });
    const behaviour = levels.find((l) => l.level === "behaviour")!;
    const incr = levels.find((l) => l.level === "incrementality")!;
    expect(["unavailable", "locked", "accumulating"]).toContain(behaviour.status);
    expect(behaviour.status).not.toBe("reported");
    expect(incr.status).not.toBe("reported");
    for (const x of behaviour.metrics) expect(x.value).toBeNull();
  });

  it("never labels stated intent or scans as a measured repeat purchase", () => {
    const { levels } = measurementLadder(facts, m);
    for (const l of levels) for (const x of l.metrics) {
      if (/intent/i.test(x.label)) expect(x.value === null || x.kind === "stated", x.label).toBe(true);
      if (/repeat/i.test(x.label) && l.level !== "behaviour" && l.level !== "incrementality") expect(x.kind).not.toBe("measured");
    }
  });

  it("holdout arms are balanced and the readout withholds outcomes until the read window", () => {
    const h = holdoutReadout(m, facts.asOf);
    expect(h.balance.p).toBeGreaterThan(0.001);
    expect(h.outcome).toBeNull();
  });

  it("filters narrow the facts", () => {
    const concern = facts.customers.find((c) => c.primary_concern)?.primary_concern;
    const f = applyFilters(facts, { concern: concern ?? undefined });
    expect(f.customers.length).toBeLessThan(facts.customers.length);
    expect(f.customers.every((c) => c.primary_concern === concern)).toBe(true);
  });
});

describe("insights", () => {
  it("every rules narrative passes the grounding and claim-language checks", async () => {
    const experiments = await db.query<{ id: string; name: string; status: string; surface: string | null }>(
      "select id, experiment_name as name, status, surface from experiments");
    const findings = computeFindings(facts, { experiments, measurement: m });
    expect(findings.length).toBeGreaterThan(3);
    for (const f of findings) {
      const n = narrativeFor(f);
      const c = checkNarrative(f, n);
      expect(c.grounding.passed, `${f.title}: ${c.grounding.unverified.join(", ")}`).toBe(true);
      expect(c.language.passed, `${f.title}: ${c.language.flagged.map((x) => x.phrase).join(", ")}`).toBe(true);
      expect(f.sampleSize).toBeGreaterThan(0);
      expect(n.limitations.length).toBeGreaterThan(20);
    }
  });
});

describe("consent and erasure", () => {
  it("withdrawing marketing consent cancels pending reminders and keeps the assignment for ITT", async () => {
    const [a] = await db.query<{ customer_id: string; id: string }>(
      `select a.customer_id, a.id from reminder_assignments a join reminder_messages msg on msg.assignment_id = a.id
        where a.arm = 'reminder' and msg.status = 'scheduled' and a.withdrawn_at is null and a.programme_id = $1 limit 1`, [PROGRAMME_ID]);
    expect(a).toBeTruthy();
    await withdrawConsent(db, a.customer_id, "marketing_reminders", "self_service");
    const pending = await db.query("select 1 from reminder_messages where assignment_id = $1 and status = 'scheduled'", [a.id]);
    expect(pending.length).toBe(0);
    const [kept] = await db.query<{ withdrawn_at: Date | null }>("select withdrawn_at from reminder_assignments where id = $1", [a.id]);
    expect(kept.withdrawn_at).not.toBeNull();
  });

  it("export returns the customer's records; erasure removes them", async () => {
    const [c] = await db.query<{ id: string }>("select customer_id as id from feedback limit 1");
    const exp = (await exportCustomer(db, c.id)) as { customer: unknown; feedback: unknown[] };
    expect(exp.customer).toBeTruthy();
    expect(exp.feedback.length).toBeGreaterThan(0);
    const summary = await eraseCustomer(db, c.id);
    expect(summary.customers).toBe(1);
    for (const t of ["customers", "qr_scans", "feedback", "consent_records", "customer_contacts", "reminder_assignments", "reminder_messages"]) {
      const col = t === "customers" ? "id" : "customer_id";
      const rows = await db.query(`select 1 from ${t} where ${col} = $1`, [c.id]);
      expect(rows.length, t).toBe(0);
    }
  });

  it("retention dry run counts without changing anything", async () => {
    const before = await db.query<{ n: number }>("select count(*)::int as n from customer_contacts");
    const r = await retentionDryRun(db);
    expect(r.length).toBe(6);
    const after = await db.query<{ n: number }>("select count(*)::int as n from customer_contacts");
    expect(after[0].n).toBe(before[0].n);
  });
});
