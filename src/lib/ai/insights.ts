/**
 * Insight runs: findings (statistics, computed) -> narrative (templates or Claude) -> grounding check -> stored.
 */
import crypto from "node:crypto";
import type { Db } from "@/lib/db";
import { loadFacts } from "@/lib/analytics/data";
import { computeFindings, type Finding } from "./findings";
import { narrativeFor, type Narrative } from "./narrative-rules";
import { evidenceNumbers, groundingCheck } from "./grounding";

export type NarrativeResult = { narratives: Narrative[]; generator: string; note?: string };

export async function generateInsights(
  db: Db,
  opts: { narrator?: (findings: Finding[]) => Promise<NarrativeResult>; limit?: number } = {},
) {
  const facts = await loadFacts(db);
  const experiments = await db.query<{ id: string; name: string; status: string }>(
    "select id, experiment_name as name, status from experiments",
  );
  const findings = computeFindings(facts, { experiments }).slice(0, opts.limit ?? 12);
  let result: NarrativeResult = { narratives: findings.map(narrativeFor), generator: "rules-v1" };
  if (opts.narrator && findings.length) {
    try {
      result = await opts.narrator(findings);
    } catch (err) {
      result = { narratives: findings.map(narrativeFor), generator: "rules-v1", note: `Claude unavailable (${(err as Error).message}); used rules-v1.` };
    }
  }
  const runId = crypto.randomUUID();
  await db.tx(async (t) => {
    for (const [i, f] of findings.entries()) {
      const n = result.narratives[i] ?? narrativeFor(f);
      const narrativeText = [n.implication, n.recommendation, n.experiment, n.limitations, ...n.success_metrics].join(" ");
      const grounding = groundingCheck(narrativeText, evidenceNumbers(f.evidence, f.sampleSize));
      const limitations = f.confidence === "preliminary"
        ? `PRELIMINARY: at least one group has fewer than 30 responses. ${n.limitations}`
        : n.limitations;
      await t.query(
        `insert into ai_insights (finding_key, title, observation, evidence, implication, recommendation, experiment,
           success_metrics, confidence, limitations, grounding, generator, run_id)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [f.key, f.title, f.observation, JSON.stringify({ ...f.evidence, sample_size: f.sampleSize, window: f.window, type: f.type }),
          n.implication, n.recommendation, n.experiment, n.success_metrics, f.confidence, limitations,
          JSON.stringify(grounding), result.generator, runId],
      );
    }
  });
  return { runId, count: findings.length, generator: result.generator, note: result.note };
}
