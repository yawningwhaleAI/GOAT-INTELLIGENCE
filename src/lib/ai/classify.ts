import { classifyRules, type Classification, type ClassifierInput } from "./classify-rules";
import { claudeEnabled, classifyWithClaude } from "./claude";

/** Claude when configured, rules otherwise; rules as fallback on any Claude failure. */
export async function classifyFeedback(input: ClassifierInput): Promise<Classification & { note?: string }> {
  if (!input.positiveText && !input.improvementText) return classifyRules(input);
  if (!claudeEnabled()) return classifyRules(input);
  try {
    return await classifyWithClaude(input);
  } catch (e) {
    return { ...classifyRules(input), note: `Claude unavailable: ${(e as Error).message}` };
  }
}
