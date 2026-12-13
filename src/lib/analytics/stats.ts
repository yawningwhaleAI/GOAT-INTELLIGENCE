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

/** Inverse standard normal CDF (Acklam's rational approximation, |error| < 1.2e-9). */
export function normInv(p: number): number {
  if (!(p > 0 && p < 1)) return NaN;
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - lo) return -normInv(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/**
 * Customers needed PER GROUP to detect p1 -> p2 with a two-sided two-proportion z-test.
 * 22% -> 30% at alpha 0.05 / power 0.8 gives ~471, matching the red-team review's "~470 per group".
 */
export function sampleSizePerGroup(p1: number, p2: number, alpha = 0.05, power = 0.8) {
  if (!(p1 >= 0 && p1 <= 1 && p2 >= 0 && p2 <= 1) || p1 === p2) return NaN;
  const za = normInv(1 - alpha / 2);
  const zb = normInv(power);
  const pbar = (p1 + p2) / 2;
  const num = za * Math.sqrt(2 * pbar * (1 - pbar)) + zb * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2));
  return Math.ceil((num * num) / ((p1 - p2) ** 2));
}

/** Sample-ratio-mismatch check: is the observed split consistent with the intended allocation? */
export function sampleRatioCheck(nA: number, nB: number, expectedShareA = 0.5) {
  const n = nA + nB;
  if (!n) return { share: NaN, p: NaN };
  const share = nA / n;
  const z = (share - expectedShareA) / Math.sqrt((expectedShareA * (1 - expectedShareA)) / n);
  return { share, p: 2 * (1 - normCdf(Math.abs(z))) };
}
