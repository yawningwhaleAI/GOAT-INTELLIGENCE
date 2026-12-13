import { describe, expect, it } from "vitest";
import { claimLanguageCheck, contentClaimCheck, groundingCheck } from "@/lib/ai/grounding";

describe("numeric grounding", () => {
  it("accepts numbers present in the evidence, including as percentages and rounded", () => {
    expect(groundingCheck("Mean 3.42 (n=118), 37% top-2 box", [3.4237, 118, 0.371]).passed).toBe(true);
  });
  it("flags a number that is not in the evidence", () => {
    const r = groundingCheck("Satisfaction rose by 18%", [3.42, 118]);
    expect(r.passed).toBe(false);
    expect(r.unverified).toContain("18%");
  });
});

describe("claim language (generated insights)", () => {
  it("flags efficacy and causal claims", () => {
    expect(claimLanguageCheck("The shampoo reduces hair fall").passed).toBe(false);
    expect(claimLanguageCheck("Low satisfaction is caused by the fragrance").passed).toBe(false);
    expect(claimLanguageCheck("Reminders drive repeat purchase").passed).toBe(false);
  });
  it("allows hedged or negated wording", () => {
    expect(claimLanguageCheck("This may be due to unclear instructions; test it.").passed).toBe(true);
    expect(claimLanguageCheck("This is not evidence of cause or of product efficacy.").passed).toBe(true);
  });
});

describe("content claims (customer-facing routine copy)", () => {
  it("blocks efficacy, medical and guarantee wording, without duplicates", () => {
    const r = contentClaimCheck("Clinically proven to stop dandruff, guaranteed. Guaranteed results.");
    expect(r.passed).toBe(false);
    const phrases = r.flagged.map((f) => f.phrase.toLowerCase());
    expect(new Set(phrases).size).toBe(phrases.length);
    expect(phrases).toEqual(expect.arrayContaining(["clinically", "proven", "guaranteed"]));
  });
  it("catches 100% claims, treatment and regrowth language", () => {
    expect(contentClaimCheck("100% results in two weeks").passed).toBe(false);
    expect(contentClaimCheck("A medicated treatment for hair loss").passed).toBe(false);
    expect(contentClaimCheck("Helps regrow hair").passed).toBe(false);
  });
  it("passes plain usage instructions", () => {
    expect(contentClaimCheck("Massage into your scalp and follow the directions on your pack. Rinse well with water.").passed).toBe(true);
  });
});
