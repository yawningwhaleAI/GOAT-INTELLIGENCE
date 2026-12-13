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
