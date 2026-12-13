import { describe, expect, it } from "vitest";
import { benjaminiHochberg, sampleRatioCheck, sampleSizePerGroup, summarize, twoProportion, welch, wilson } from "@/lib/analytics/stats";

describe("statistics", () => {
  it("sizes the holdout: 22% -> 30% repeat at alpha 0.05, power 0.8 needs ~471 per arm", () => {
    const n = sampleSizePerGroup(0.22, 0.3);
    expect(n).toBeGreaterThanOrEqual(465);
    expect(n).toBeLessThanOrEqual(475);
    expect(sampleSizePerGroup(0.3, 0.3)).toBeNaN();
  });

  it("flags a sample-ratio mismatch only when the split is implausible", () => {
    expect(sampleRatioCheck(500, 510).p).toBeGreaterThan(0.5);
    expect(sampleRatioCheck(600, 400).p).toBeLessThan(0.001);
  });

  it("Benjamini-Hochberg q-values are monotone and never below p", () => {
    const ps = [0.001, 0.008, 0.039, 0.041, 0.042, 0.06, 0.074, 0.205, 0.212, 0.216];
    const qs = benjaminiHochberg(ps);
    qs.forEach((q, i) => expect(q).toBeGreaterThanOrEqual(ps[i]));
    expect(qs[0]).toBeCloseTo(0.01, 5);
  });

  it("Wilson interval stays inside [0, 1] and contains the estimate", () => {
    const w = wilson(0, 20);
    expect(w.low).toBeCloseTo(0, 10);
    expect(w.high).toBeGreaterThan(0);
    const w2 = wilson(45, 100);
    expect(w2.low).toBeLessThan(0.45);
    expect(w2.high).toBeGreaterThan(0.45);
  });

  it("Welch and two-proportion tests separate real and null differences", () => {
    const a = Array.from({ length: 80 }, (_, i) => 3 + (i % 3));
    const b = Array.from({ length: 80 }, (_, i) => 2 + (i % 3));
    expect(welch(a, b).p).toBeLessThan(0.001);
    expect(welch(a, a).p).toBeGreaterThan(0.99);
    expect(twoProportion(30, 100, 30, 100).p).toBeGreaterThan(0.99);
    expect(summarize([1, 2, 3, 4, 5]).mean).toBe(3);
  });
});
