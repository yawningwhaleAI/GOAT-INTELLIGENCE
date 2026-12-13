import { claudeEnabled, copilotWithClaude, type CopilotAnswer } from "./claude";
import { copilotRules } from "./copilot-rules";
import type { ToolContext } from "./copilot-tools";
import { claimLanguageCheck, evidenceNumbers, groundingCheck } from "./grounding";

export type GroundedAnswer = CopilotAnswer & { grounding: ReturnType<typeof groundingCheck>; language: ReturnType<typeof claimLanguageCheck>; note?: string };

/** Answers are checked: every number must appear in the tool results gathered for this answer, and causal/efficacy claims are flagged. */
export async function askCopilot(question: string, history: { role: "user" | "assistant"; content: string }[], ctx: ToolContext): Promise<GroundedAnswer> {
  let a: CopilotAnswer;
  let note: string | undefined;
  if (claudeEnabled()) {
    try {
      a = await copilotWithClaude(question, history, ctx);
    } catch (e) {
      note = `Claude unavailable (${(e as Error).message}). Answered with the rules engine.`;
      a = copilotRules(question, ctx);
    }
  } else a = copilotRules(question, ctx);
  const grounding = groundingCheck(a.answer, evidenceNumbers(a.calls.map((c) => c.result)));
  const language = claimLanguageCheck(a.answer);
  return { ...a, grounding, language, note };
}
