import { describe, expect, it } from "vitest";
import { classifyRules } from "@/lib/ai/classify-rules";
import { parseFilters } from "@/lib/analytics/filters";
import { programmeClock, intentUnlocked, repeatUnlocked, DEFAULT_SETTINGS } from "@/lib/analytics/measurement";

describe("rules classifier", () => {
  it("labels irritation as a high-severity negative theme", () => {
    const c = classifyRules({ positiveText: null, improvementText: "My scalp started itching and there was redness", satisfaction: 2 });
    expect(c.negative_themes).toContain("scalp_irritation");
    expect(c.severity).toBe("high");
    expect(c.classifier).toBe("rules-v1");
  });
  it("picks up conditioner-routine confusion and fragrance", () => {
    const c = classifyRules({ positiveText: "Nice smell", improvementText: "Not sure whether to use the conditioner every time", satisfaction: 4 });
    expect(c.themes).toEqual(expect.arrayContaining(["conditioner_routine", "fragrance"]));
  });
});

describe("filters", () => {
  it("drops malformed dates and 'all'", () => {
    expect(parseFilters({ from: "2026-01-01", to: "nope", product: "all", concern: "dandruff" })).toEqual({ from: "2026-01-01", concern: "dandruff" });
  });
});

describe("programme clock (staged reporting)", () => {
  const s = { ...DEFAULT_SETTINGS, launch_date: "2026-01-01" };
  const at = (d: string) => programmeClock(s, new Date(`${d}T12:00:00Z`)).phase;
  it("reports engagement only for the first 90 days", () => {
    expect(at("2025-12-31")).toBe("pre_launch");
    expect(at("2026-02-15")).toBe("engagement_only");
    expect(intentUnlocked(at("2026-02-15"))).toBe(false);
  });
  it("unlocks intent from day 90 and repeat purchase only at months 6-9", () => {
    expect(at("2026-04-15")).toBe("intent_reporting");
    expect(repeatUnlocked(at("2026-04-15"))).toBe(false);
    expect(at("2026-08-01")).toBe("repeat_read");
    expect(at("2026-11-01")).toBe("post_read");
  });
  it("is not configured without a launch date", () => {
    expect(programmeClock({ ...DEFAULT_SETTINGS, launch_date: null }, new Date()).phase).toBe("not_configured");
  });
});
