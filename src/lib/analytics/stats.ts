/** Small, dependency-free statistics used by dashboards, the insight engine and the copilot. */

export const round = (x: number, dp = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** dp) / 10 ** dp : NaN);
export const pct = (num: number, den: number) => (den > 0 ? num / den : NaN);

export function mean(xs: number[]) {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
}
export function variance(xs: number[]) {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1);
}

/** Standard normal CDF (Abramowitz–Stegun 7.1.26 via erf). */
export function normCdf(z: number) {
  const t = 1 / (1 + 0.3275911 * (Math.abs(z) / Math.SQRT2));
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/** Student-t two-sided p-value via a normal approximation corrected for small df. */
function tTwoSidedP(t: number, df: number) {
  if (!Number.isFinite(t) || !Number.isFinite(df) || df <= 0) return NaN;
  // Cornish-Fisher style adjustment: converts t to an approximately standard-normal z.
  const z = t * (1 - 1 / (4 * df)) / Math.sqrt(1 + (t * t) / (2 * df));
  return 2 * (1 - normCdf(Math.abs(z)));
}

export type MeanSummary = { n: number; mean: number; sd: number; ciLow: number; ciHigh: number };
export function summarize(xs: number[]): MeanSummary {
  const n = xs.length;
  const m = mean(xs);
  const sd = Math.sqrt(variance(xs));
  const half = n >= 2 ? 1.96 * (sd / Math.sqrt(n)) : NaN;
  return { n, mean: m, sd, ciLow: m - half, ciHigh: m + half };
}

/** Welch's unequal-variance t-test. */
export function welch(a: number[], b: number[]) {
  const va = variance(a), vb = variance(b);
  const na = a.length, nb = b.length;
  const se = Math.sqrt(va / na + vb / nb);
  const diff = mean(a) - mean(b);
  const t = diff / se;
  const df = (va / na + vb / nb) ** 2 / ((va / na) ** 2 / (na - 1) + (vb / nb) ** 2 / (nb - 1));
  return { diff, t, df, p: tTwoSidedP(t, df) };
}

/** Two-proportion z-test (pooled) with Wald CI on the difference. */
export function twoProportion(x1: number, n1: number, x2: number, n2: number) {
  const p1 = x1 / n1, p2 = x2 / n2;
  const pPool = (x1 + x2) / (n1 + n2);
  const se = Math.sqrt(pPool * (1 - pPool) * (1 / n1 + 1 / n2));
  const z = (p1 - p2) / se;
  const seDiff = Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2);
  return { p1, p2, diff: p1 - p2, z, p: 2 * (1 - normCdf(Math.abs(z))), ciLow: p1 - p2 - 1.96 * seDiff, ciHigh: p1 - p2 + 1.96 * seDiff };
}

/** Wilson score interval for a single proportion. */
export function wilson(x: number, n: number) {
  if (n === 0) return { p: NaN, low: NaN, high: NaN };
  const z = 1.96, p = x / n;
  const den = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / den;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
  return { p, low: centre - half, high: centre + half };
}

/** Sample-size rule used everywhere: below 30 is "preliminary". */
export const MIN_N = 30;

export type Confidence = "high" | "medium" | "low" | "preliminary";
export function confidenceFor(p: number, minGroupN: number): Confidence {
  if (minGroupN < MIN_N) return "preliminary";
  if (p < 0.01 && minGroupN >= 50) return "high";
  if (p < 0.05) return "medium";
  return "low";
}

/**
 * Benjamini–Hochberg adjusted p-values (false discovery rate). Used whenever many segments
 * are tested at once, so a "finding" is not just one of the 1-in-20 chance hits.
 */
export function benjaminiHochberg(ps: number[]): number[] {
  const idx = ps.map((p, i) => ({ p: Number.isFinite(p) ? p : 1, i })).sort((a, b) => a.p - b.p);
  const m = idx.length;
  const adj = new Array<number>(m);
  let prev = 1;
  for (let k = m - 1; k >= 0; k--) {
    const v = Math.min(prev, (idx[k].p * m) / (k + 1));
    adj[idx[k].i] = v;
    prev = v;
  }
  return adj;
}
export const FDR_Q = 0.1;
