/** Shared vocabulary. Codes are stored in the DB; labels are for display only. */

export const CONCERNS = ["hair_damage", "dry_frizzy", "hair_fall", "dandruff", "lack_of_shine", "weak_brittle", "other"] as const;
export type Concern = (typeof CONCERNS)[number];
export const CONCERN_LABEL: Record<Concern, string> = {
  hair_damage: "Hair damage",
  dry_frizzy: "Dry & frizzy hair",
  hair_fall: "Hair fall",
  dandruff: "Dandruff",
  lack_of_shine: "Lack of shine",
  weak_brittle: "Weak or brittle hair",
  other: "Other",
};

export const HAIR_TYPES = ["straight", "wavy", "curly", "coily"] as const;
export type HairType = (typeof HAIR_TYPES)[number];
export const HAIR_TEXTURES = ["fine", "medium", "thick"] as const;
export type HairTexture = (typeof HAIR_TEXTURES)[number];
export const TREATMENTS = ["chemically_treated", "coloured", "heat_styled", "untreated"] as const;
export type Treatment = (typeof TREATMENTS)[number];
export const TREATMENT_LABEL: Record<Treatment, string> = {
  chemically_treated: "Chemically treated",
  coloured: "Coloured",
  heat_styled: "Regularly heat-styled",
  untreated: "Untreated",
};
export const WASH_FREQ = ["daily", "every_2_3_days", "twice_weekly", "weekly_or_less"] as const;
export type WashFreq = (typeof WASH_FREQ)[number];
export const WASH_LABEL: Record<WashFreq, string> = {
  daily: "Daily",
  every_2_3_days: "Every 2–3 days",
  twice_weekly: "Twice a week",
  weekly_or_less: "Once a week or less",
};

export const PURCHASE_CHANNELS = ["goat_website", "zepkit", "blipto", "instakit", "other_online", "offline_store", "gift", "prefer_not_say"] as const;
export type PurchaseChannel = (typeof PURCHASE_CHANNELS)[number];
export const CHANNEL_LABEL: Record<string, string> = {
  goat_website: "GOAT website",
  zepkit: "Zepkit",
  blipto: "Blipto",
  instakit: "Instakit",
  other_online: "Other online store",
  offline_store: "Offline store",
  gift: "Received as a gift",
  prefer_not_say: "Prefer not to say",
  other: "Other",
};

export const IMPROVEMENT = ["noticeable", "slight", "none_yet", "worse", "too_early"] as const;
export type Improvement = (typeof IMPROVEMENT)[number];
export const IMPROVEMENT_LABEL: Record<Improvement, string> = {
  noticeable: "Yes, a noticeable difference",
  slight: "A slight difference",
  none_yet: "No difference yet",
  worse: "It feels worse",
  too_early: "Too early to tell",
};

export const EASE = ["very_easy", "easy", "okay", "difficult"] as const;
export type Ease = (typeof EASE)[number];
export const EASE_LABEL: Record<Ease, string> = {
  very_easy: "Very easy",
  easy: "Easy",
  okay: "Okay",
  difficult: "Difficult",
};

export const USAGE_DURATION = ["under_1_week", "1_2_weeks", "3_4_weeks", "over_4_weeks"] as const;
export type UsageDuration = (typeof USAGE_DURATION)[number];
export const DURATION_LABEL: Record<UsageDuration, string> = {
  under_1_week: "Under 1 week",
  "1_2_weeks": "1–2 weeks",
  "3_4_weeks": "3–4 weeks",
  over_4_weeks: "Over 4 weeks",
};

export const LIKED = ["how_hair_feels", "fragrance", "lather", "results", "routine_simplicity", "packaging", "value"] as const;
export type Liked = (typeof LIKED)[number];
export const LIKED_LABEL: Record<Liked, string> = {
  how_hair_feels: "How my hair feels",
  fragrance: "Fragrance",
  lather: "Lather",
  results: "Results so far",
  routine_simplicity: "Easy to fit into my routine",
  packaging: "Packaging",
  value: "Value for money",
};

export const IMPROVE_AREAS = ["fragrance", "price", "packaging", "instructions", "results_speed", "texture", "availability"] as const;
export type ImproveArea = (typeof IMPROVE_AREAS)[number];
export const IMPROVE_LABEL: Record<ImproveArea, string> = {
  fragrance: "Fragrance",
  price: "Price",
  packaging: "Packaging",
  instructions: "Clearer instructions",
  results_speed: "Faster results",
  texture: "Texture / lather",
  availability: "Availability",
};

export const INTENT = ["definitely", "probably", "not_sure", "probably_not", "definitely_not"] as const;
export type Intent = (typeof INTENT)[number];
export const INTENT_LABEL: Record<Intent, string> = {
  definitely: "Definitely",
  probably: "Probably",
  not_sure: "Not sure",
  probably_not: "Probably not",
  definitely_not: "Definitely not",
};

/** Feedback theme taxonomy used by both the rules classifier and Claude. */
export const THEMES = [
  "perceived_repair",
  "softness_feel",
  "frizz_expectations",
  "hair_fall_expectations",
  "dandruff_efficacy",
  "conditioner_routine",
  "usage_confusion",
  "fragrance",
  "packaging",
  "price_value",
  "texture_lather",
  "expectation_gap",
  "availability_delivery",
  "scalp_irritation",
  "other",
] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_LABEL: Record<Theme, string> = {
  perceived_repair: "Perceived repair benefits",
  softness_feel: "Softness & feel",
  frizz_expectations: "Frizz expectations",
  hair_fall_expectations: "Hair-fall expectations",
  dandruff_efficacy: "Dandruff results",
  conditioner_routine: "Conditioner routine confusion",
  usage_confusion: "Difficulty understanding usage",
  fragrance: "Fragrance preferences",
  packaging: "Packaging experience",
  price_value: "Price sensitivity",
  texture_lather: "Texture & lather",
  expectation_gap: "Expectations vs experience",
  availability_delivery: "Availability & delivery",
  scalp_irritation: "Possible scalp irritation",
  other: "Other",
};
export const THEME_CATEGORY: Record<Theme, string> = {
  perceived_repair: "product_performance",
  softness_feel: "product_performance",
  frizz_expectations: "product_performance",
  hair_fall_expectations: "product_performance",
  dandruff_efficacy: "product_performance",
  conditioner_routine: "usage_education",
  usage_confusion: "usage_education",
  fragrance: "sensory",
  packaging: "packaging",
  price_value: "commercial",
  texture_lather: "sensory",
  expectation_gap: "expectations",
  availability_delivery: "commercial",
  scalp_irritation: "safety_review",
  other: "other",
};
export const SENTIMENTS = ["positive", "neutral", "negative", "mixed"] as const;
export type Sentiment = (typeof SENTIMENTS)[number];

export const ROLES = ["admin", "analyst", "viewer"] as const;
export type Role = (typeof ROLES)[number];
/** What each role may do. Viewers see aggregates only — never verbatim customer text. */
export const PERMISSIONS = {
  viewAggregates: ["admin", "analyst", "viewer"],
  viewVerbatims: ["admin", "analyst"],
  runAI: ["admin", "analyst"],
  manageWork: ["admin", "analyst"], // recommendations + experiments
  manageContent: ["admin"],
  managePrivacy: ["admin"],
} as const satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof PERMISSIONS;
export const can = (role: Role, p: Permission) => (PERMISSIONS[p] as readonly Role[]).includes(role);

export const RECO_STATUSES = ["new", "under_review", "approved", "in_progress", "completed", "rejected"] as const;
export type RecoStatus = (typeof RECO_STATUSES)[number];
export const RECO_STATUS_LABEL: Record<RecoStatus, string> = {
  new: "New",
  under_review: "Under review",
  approved: "Approved",
  in_progress: "In progress",
  completed: "Completed",
  rejected: "Rejected",
};
export const RECO_AREAS = ["product_education", "listing_content", "creative", "product_development", "packaging", "cx", "pricing"] as const;
export const RECO_AREA_LABEL: Record<(typeof RECO_AREAS)[number], string> = {
  product_education: "Product education",
  listing_content: "Listing & FAQ content",
  creative: "Creative",
  product_development: "Product development",
  packaging: "Packaging",
  cx: "Customer experience",
  pricing: "Pricing",
};

export const label = (map: Record<string, string>, code: string | null | undefined) =>
  code == null ? "Not provided" : (map[code] ?? code);
