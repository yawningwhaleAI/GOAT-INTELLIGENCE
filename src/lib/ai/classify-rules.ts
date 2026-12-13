/**
 * Deterministic feedback classifier ("rules-v1"). Used when no ANTHROPIC_API_KEY is set,
 * and as the fallback if a Claude call fails. Transparent by design: every label can be
 * traced to a keyword. Lexicon written independently of the synthetic phrase bank.
 */
import { THEME_CATEGORY, type Concern, type Sentiment, type Theme } from "@/lib/domain";

export type Classification = {
  main_theme: Theme;
  themes: Theme[];
  negative_themes: Theme[];
  sentiment: Sentiment;
  product_mentioned: string | null;
  concern_mentioned: Concern | null;
  category: string;
  severity: "low" | "medium" | "high";
  confidence: number;
  classifier: string;
};

export type ClassifierInput = {
  positiveText: string | null;
  improvementText: string | null;
  satisfaction: number | null;
};

const LEX: [Theme, RegExp][] = [
  ["scalp_irritation", /\b(itch\w*|irritat\w*|redness|rash\w*|burning|allerg\w*)\b/i],
  ["conditioner_routine", /conditioner[^.]*\b(confus\w*|not sure|unclear|how long|order|every time|should|didn'?t understand|instead of|roots)\b|\b(confus\w*|not sure|unclear|order)\b[^.]*conditioner/i],
  ["usage_confusion", /\b(instructions?|how often|how much|how long|didn'?t understand|confus\w*|too small to read)\b/i],
  ["frizz_expectations", /\bfrizz\w*|\bpuff\w*/i],
  ["hair_fall_expectations", /\bhair ?fall\b|losing (a lot of )?hair|hair on (my )?comb|\bshedding\b/i],
  ["dandruff_efficacy", /\bdandruff\b|\bflak\w*/i],
  ["perceived_repair", /\b(breakage|split ends?|stronger|healthier|repair\w*|less damaged|snap)\b/i],
  ["softness_feel", /\b(soft\w*|smooth\w*|silky|manageable|nourish\w*|detangle|rough|straw-like|dry)\b/i],
  ["fragrance", /\b(fragrance|smell\w*|scent|khushboo|perfume)\b/i],
  ["packaging", /\b(cap|leak\w*|bottle|tube|pump|packag\w*|jar)\b/i],
  ["price_value", /\b(price\w*|expensive|pricey|costly|value|worth|discount)\b/i],
  ["texture_lather", /\b(lather\w*|foam\w*|texture|creamy)\b/i],
  ["expectation_gap", /\b(expect\w*|hoped|bigger change|slower than)\b/i],
  ["availability_delivery", /\b(out of stock|in stock|delivery|delivered|couldn'?t find|availab\w*)\b/i],
];

// Words that flip a phrase in the "liked" box, or confirm a complaint.
const NEGATIVE_CUES = /\b(didn'?t like|don'?t like|too (strong|expensive|much)|worse|broke|leak\w*|itch\w*|confus\w*|unclear|expensive|pricey|disappoint\w*|waste)\b/i;

const PRODUCT_PATTERNS: [string, RegExp][] = [
  ["bond-repair-conditioner", /conditioner/i],
  ["bond-repair-mask", /\bmask\b/i],
  ["rosemary-hairfall-shampoo", /rosemary/i],
  ["bond-repair-shampoo", /\bshampoo\b/i],
];
const CONCERN_PATTERNS: [Concern, RegExp][] = [
  ["dry_frizzy", /frizz/i],
  ["dandruff", /dandruff|flak/i],
  ["hair_fall", /hair ?fall|losing (a lot of )?hair|shedding/i],
  ["hair_damage", /damage|breakage|split ends/i],
];

/** Theme priority when picking the single main theme: safety first, then actionable complaints. */
const PRIORITY: Theme[] = [
  "scalp_irritation", "packaging", "conditioner_routine", "usage_confusion", "frizz_expectations",
  "hair_fall_expectations", "dandruff_efficacy", "expectation_gap", "price_value", "fragrance",
  "availability_delivery", "texture_lather", "perceived_repair", "softness_feel", "other",
];

function themesIn(text: string): Theme[] {
  const found: Theme[] = [];
  for (const [theme, re] of LEX) if (re.test(text)) found.push(theme);
  // A conditioner-routine sentence also matches generic usage words; keep the specific one.
  if (found.includes("conditioner_routine")) return found.filter((t) => t !== "usage_confusion");
  return found;
}

export function classifyRules(input: ClassifierInput): Classification {
  const pos = (input.positiveText ?? "").trim();
  const neg = (input.improvementText ?? "").trim();
  const posThemes = pos ? themesIn(pos) : [];
  const negThemes = neg ? themesIn(neg) : [];
  // Text written in the "liked" box but containing a complaint cue counts as negative.
  const posIsActuallyNegative = pos && NEGATIVE_CUES.test(pos) && !neg;

  const all = [...new Set([...negThemes, ...posThemes])];
  const negSet = new Set(posIsActuallyNegative ? [...negThemes, ...posThemes] : negThemes);

  let sentiment: Sentiment;
  if (!pos && !neg) sentiment = "neutral";
  else if (pos && neg) sentiment = "mixed";
  else if (neg || posIsActuallyNegative) sentiment = "negative";
  else sentiment = "positive";

  const ranked = PRIORITY.filter((t) => negSet.has(t));
  const main_theme: Theme = ranked[0] ?? PRIORITY.find((t) => all.includes(t)) ?? "other";

  const text = `${pos} ${neg}`;
  const severity: Classification["severity"] =
    all.includes("scalp_irritation") ? "high"
    : (negSet.has("packaging") && /leak|broke/i.test(neg)) || (sentiment !== "positive" && (input.satisfaction ?? 5) <= 2) ? "medium"
    : "low";

  const hits = all.length;
  const confidence = !pos && !neg ? 0.2 : hits === 0 ? 0.35 : Math.min(0.92, 0.6 + 0.1 * hits);

  return {
    main_theme,
    themes: all.length ? all : ["other"],
    negative_themes: PRIORITY.filter((t) => negSet.has(t)),
    sentiment,
    product_mentioned: PRODUCT_PATTERNS.find(([, re]) => re.test(text))?.[0] ?? null,
    concern_mentioned: CONCERN_PATTERNS.find(([, re]) => re.test(text))?.[0] ?? null,
    category: THEME_CATEGORY[main_theme],
    severity,
    confidence: Math.round(confidence * 1000) / 1000,
    classifier: "rules-v1",
  };
}
