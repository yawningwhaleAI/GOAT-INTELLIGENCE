/**
 * Insight runs: findings (statistics, computed) -> narrative (templates or Claude) -> checks -> stored.
 * Each stored insight keeps four layers apart: observed fact (server-rendered numbers), pattern,
 * hypothesis, recommended experiment, plus next action, sample size, data period, supporting metrics,
 * evidence strength and limitations. Two checks run on every narrative:
 *   - numeric grounding: every number must come from the evidence;
 *   - claim language: no unhedged efficacy or causal claims from subjective feedback.
 * A Claude narrative that fails either check is replaced by the rules narrative for that finding.
 */
import crypto from "node:crypto";
import type { Db } from "@/lib/db";
import { loadFacts } from "@/lib/analytics/data";
import { loadMeasurement } from "@/lib/analytics/measurement";
import { computeFindings, type Finding } from "./findings";
import { narrativeFor, type Narrative } from "./narrative-rules";
import { claimLanguageCheck, evidenceNumbers, groundingCheck } from "./grounding";

export type NarrativeResult = { narratives: Narrative[]; generator: string; note?: string };

export const narrativeText = (n: Narrative) =>
  [n.pattern, n.hypothesis, n.recommended_experiment, n.next_action, n.limitations, ...n.success_metrics].join(" ");

export function checkNarrative(f: Finding, n: Narrative) {
  const grounding = groundingCheck(narrativeText(n), evidenceNumbers(f.evidence, f.sampleSize));
  const language = claimLanguageCheck(`${f.observation} ${narrativeText(n)}`);
  return { grounding, language, passed: grounding.passed && language.passed };
}

export async function generateInsights(
  db: Db,
  opts: { narrator?: (findings: Finding[]) => Promise<NarrativeResult>; limit?: number } = {},
) {
  const [facts, measurement] = await Promise.all([loadFacts(db), loadMeasurement(db)]);
  const experiments = await db.query<{ id: string; name: string; status: string; surface: string | null }>(
    "select id, experiment_name as name, status, surface from experiments",
  );
  const findings = computeFindings(facts, { experiments, measurement }).slice(0, opts.limit ?? 12);
  let result: NarrativeResult = { narratives: findings.map(narrativeFor), generator: "rules-v1" };
  if (opts.narrator && findings.length) {
    try {
      result = await opts.narrator(findings);
    } catch (err) {
      result = { narratives: findings.map(narrativeFor), generator: "rules-v1", note: `Claude unavailable (${(err as Error).message}); used rules-v1.` };
    }
  }
  const runId = crypto.randomUUID();
  let replaced = 0;
  await db.tx(async (t) => {
    for (const [i, f] of findings.entries()) {
      let n = result.narratives[i] ?? narrativeFor(f);
      let generator = result.generator;
      let check = checkNarrative(f, n);
      if (!check.passed && generator !== "rules-v1") {
        // Do not publish a narrative with unverified numbers or causal/efficacy claims.
        n = narrativeFor(f);
        generator = `rules-v1 (replaced ${result.generator}: ${check.grounding.passed ? "" : "unverified numbers "}${check.language.passed ? "" : "claim language"})`.trim();
        check = checkNarrative(f, n);
        replaced++;
      }
      const limitations = f.confidence === "preliminary"
        ? `PRELIMINARY: small sample or measurement not yet mature. ${n.limitations}`
        : n.limitations;
      await t.query(
        `insert into ai_insights (finding_key, title, observation, evidence, pattern, hypothesis, recommended_experiment, next_action,
           success_metrics, confidence, limitations, grounding, language_check, generator, run_id, sample_size, period_start, period_end, measurement_level)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
        [f.key, f.title, f.observation, JSON.stringify({ ...f.evidence, type: f.type }),
          n.pattern, n.hypothesis, n.recommended_experiment, n.next_action, n.success_metrics, f.confidence, limitations,
          JSON.stringify(check.grounding), JSON.stringify(check.language), generator, runId,
          f.sampleSize, f.window?.from || null, f.window?.to || null, f.level ?? null],
      );
    }
  });
  return { runId, count: findings.length, generator: result.generator, note: result.note, replaced };
}
