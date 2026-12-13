"use server";
/**
 * Growth copilot. The model never touches the database: it can only call the whitelisted, read-only
 * analytics functions in copilot-tools.ts, over anonymised fact tables. Verbatims only for roles allowed to read them.
 */
import { z } from "zod";
import { getDb } from "@/lib/db";
import { assertPermission, audit } from "@/lib/auth/session";
import { can } from "@/lib/domain";
import { loadFacts } from "@/lib/analytics/data";
import { loadMeasurement } from "@/lib/analytics/measurement";
import { askCopilot, type GroundedAnswer } from "@/lib/ai/copilot";

const Input = z.object({
  question: z.string().trim().min(2).max(800),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(6000) })).max(12),
});

export async function ask(input: z.infer<typeof Input>): Promise<{ ok: true; answer: GroundedAnswer } | { ok: false; error: string }> {
  let s;
  try { s = await assertPermission("viewAggregates"); } catch (e) { return { ok: false, error: (e as Error).message }; }
  const p = Input.safeParse(input);
  if (!p.success) return { ok: false, error: "Ask a question of 2–800 characters." };
  const db = await getDb();
  const [facts, measurement, experiments] = await Promise.all([
    loadFacts(db), loadMeasurement(db),
    db.query<{ id: string; name: string; status: string; surface: string | null; measurement_level: string | null; primary_kpi: string; readable_from: string | null }>(
      "select id, experiment_name as name, status, surface, measurement_level, primary_kpi, readable_from::text as readable_from from experiments"),
  ]);
  const answer = await askCopilot(p.data.question, p.data.history, { facts, measurement, experiments, canViewVerbatims: can(s.role, "viewVerbatims") });
  await audit(s, "copilot_question", "copilot", { chars: p.data.question.length, tools: answer.calls.map((c) => c.tool), mode: answer.mode,
    grounded: answer.grounding.passed, language_ok: answer.language.passed });
  return { ok: true, answer };
}
