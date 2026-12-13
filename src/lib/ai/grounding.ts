/**
 * Numeric grounding check. Any number in generated text must match a number in the evidence
 * (as a value, a percentage of it, or a rounded form), or be on a short allow-list of
 * non-statistical numbers (pack sizes, day windows). Anything else is flagged as unverified.
 */
const ALLOWED_CONSTANTS = new Set([100, 200, 250, 5, 7, 14, 21, 24, 28, 30, 35, 42, 48, 60, 90, 95]);

export function extractNumbers(text: string): string[] {
  const withoutDates = text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ");
  return (withoutDates.match(/(?<![\w.])\d+(?:[.,]\d+)?%?/g) ?? []).filter((n) => !/^\d{4}$/.test(n.replace("%", ""))); // ignore years
}

function candidates(v: number): number[] {
  const out = [v, v * 100];
  return out.flatMap((x) => [x, Math.round(x), Math.round(x * 10) / 10, Math.round(x * 100) / 100, Math.round(x * 1000) / 1000]);
}

export function groundingCheck(text: string, evidenceValues: number[], opts: { smallIntegersOk?: boolean } = {}) {
  const pool = evidenceValues.filter(Number.isFinite).flatMap(candidates);
  const numbers = extractNumbers(text);
  const unverified: string[] = [];
  for (const raw of numbers) {
    const v = Number(raw.replace("%", "").replace(",", ""));
    if (ALLOWED_CONSTANTS.has(v)) continue;
    if (opts.smallIntegersOk !== false && Number.isInteger(v) && v <= 10) continue;
    if (pool.some((p) => Math.abs(p - v) < 0.051)) continue;
    unverified.push(raw);
  }
  return { checked: numbers.length, unverified, passed: unverified.length === 0 };
}

/** Collect every numeric value from nested evidence objects. */
export function evidenceNumbers(...objs: unknown[]): number[] {
  const out: number[] = [];
  const walk = (o: unknown) => {
    if (typeof o === "number") out.push(o);
    else if (typeof o === "string" && /^-?\d+(\.\d+)?$/.test(o)) out.push(Number(o));
    else if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === "object") Object.values(o).forEach(walk);
  };
  objs.forEach(walk);
  return out;
}

/**
 * Claim-language check. Subjective feedback cannot show that a product works, or what caused a
 * difference between groups. Generated text that asserts efficacy or causation is flagged; the same
 * words are allowed when hedged or negated ("may be due to", "not evidence of cause").
 */
const EFFICACY = /\b(clinically|proven|proves?|guarantee[sd]?|cures?|heals?|works|effective(?:ness)?|repairs? (?:your |the )?hair|reduces? hair ?fall|stops? hair ?fall|eliminates? dandruff|improves? hair (?:health|quality|strength))\b/gi;
const CAUSAL = /\b(causes?|caused|causing|leads? to|led to|results? in|resulted in|due to|because of|drives?|driven by|driving|thanks to|effect of|impact of)\b/gi;
const HEDGE = /\b(may|might|could|whether|possibly|perhaps|if|test|tests|testing|hypothes\w*|not|no|cannot|can't|never|isn't|without|unknown)\b/i;

export function claimLanguageCheck(text: string) {
  const flagged: { phrase: string; kind: "efficacy" | "causal" }[] = [];
  for (const [re, kind] of [[EFFICACY, "efficacy"], [CAUSAL, "causal"]] as const) {
    for (const m of text.matchAll(re)) {
      const before = text.slice(Math.max(0, (m.index ?? 0) - 60), m.index).split(/\s+/).slice(-7).join(" ");
      if (HEDGE.test(before)) continue;
      flagged.push({ phrase: m[0], kind });
    }
  }
  return { passed: flagged.length === 0, flagged };
}

/**
 * Customer-facing copy check (routine content editor). Blocks efficacy, medical and guarantee
 * wording, which needs substantiation and regulatory sign-off before it can appear in the journey.
 * Hedging does not excuse it here: instructions should not mention results at all.
 */
const MEDICAL = /\b(treat(?:s|ment)?|therap\w*|medicated|prevents? hair ?(?:loss|fall)|regrow\w*|dermatologist[- ]?(?:approved|tested|recommended)|guaranteed?|permanent(?:ly)?)\b|\b100\s?%/gi;
export function contentClaimCheck(text: string) {
  const flagged: { phrase: string; kind: "efficacy" | "medical" }[] = [];
  for (const m of text.matchAll(EFFICACY)) flagged.push({ phrase: m[0], kind: "efficacy" });
  for (const m of text.matchAll(MEDICAL)) flagged.push({ phrase: m[0], kind: "medical" });
  const seen = new Set<string>();
  const unique = flagged.filter((f) => { const k = f.phrase.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  return { passed: unique.length === 0, flagged: unique };
}
