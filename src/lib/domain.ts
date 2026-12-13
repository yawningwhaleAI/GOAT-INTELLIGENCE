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

/** Optional pin code -> postal region (first PIN digit). Analytics only ever see the region. */
export const POSTAL_REGIONS = ["north", "up_uttarakhand", "rajasthan_gujarat", "west_central", "south_ka_ap_ts", "south_tn_kl", "east_northeast", "bihar_jharkhand", "army_postal"] as const;
export type PostalRegion = (typeof POSTAL_REGIONS)[number];
export const REGION_LABEL: Record<PostalRegion, string> = {
  north: "North (Delhi, Haryana, Punjab, HP, J&K)",
  up_uttarakhand: "Uttar Pradesh & Uttarakhand",
  rajasthan_gujarat: "Rajasthan & Gujarat",
  west_central: "Maharashtra, Goa, MP & Chhattisgarh",
  south_ka_ap_ts: "Karnataka, Andhra Pradesh & Telangana",
  south_tn_kl: "Tamil Nadu & Kerala",
  east_northeast: "East & North-East",
  bihar_jharkhand: "Bihar & Jharkhand",
  army_postal: "Army Postal Service",
};
export const PIN_RE = /^[1-9][0-9]{5}$/;
export const regionFromPin = (pin: string | null | undefined): PostalRegion | null =>
  pin && PIN_RE.test(pin) ? POSTAL_REGIONS[Number(pin[0]) - 1] : null;

/** Stock channel of a QR campaign (where the tagged pack was shipped). Not a verified purchase channel. */
export const STOCK_CHANNELS = ["goat_website", "zepkit", "blipto", "instakit"] as const;
export type StockChannel = (typeof STOCK_CHANNELS)[number];
export const CHANNEL_LABEL: Record<string, string> = {
  goat_website: "GOAT website",
  zepkit: "Zepkit",
  blipto: "Blipto",
  instakit: "Instakit",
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
  manageProgramme: ["admin"], // launch date, reminder schedule, arm split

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

/** The measurement ladder (red-team review §B6). Each metric in the product is tagged with one level. */
export const MEASUREMENT_LEVELS = ["exposure", "engagement", "intent", "behaviour", "incrementality", "feedback"] as const;
export type MeasurementLevel = (typeof MEASUREMENT_LEVELS)[number];
export const LEVEL_META: Record<MeasurementLevel, { label: string; what: string; caveat: string }> = {
  exposure: { label: "Exposure", what: "QR-tagged units shipped", caveat: "Warehouse dispatch, entered by GOAT. Not sales." },
  engagement: { label: "Engagement", what: "Unique scans, completed profiles, consented opt-ins", caveat: "Not repeat purchase. Scanners are a self-selected group." },
  intent: { label: "Intent", what: "Reminder link clicks and routine engagement", caveat: "Clicks are not orders." },
  behaviour: { label: "Behaviour", what: "Verified repeat orders", caveat: "Only from per-group coupon reports or order integrations. Otherwise unavailable." },
  incrementality: { label: "Incrementality", what: "Reminder vs randomised no-reminder holdout", caveat: "The only causal comparison GOAT controls. Readable at 6–9 months." },
  feedback: { label: "Feedback", what: "Satisfaction, usage experience, stated repurchase intent and comments", caveat: "Self-reported by people who chose to answer. Not evidence of product efficacy; stated intent is not a purchase." },
};

export const EXPERIMENT_EXECUTION = ["in_product", "listing", "search_ads", "reminders", "platform_assortment", "other"] as const;
export const EXECUTION_LABEL: Record<(typeof EXPERIMENT_EXECUTION)[number], string> = {
  in_product: "In the QR experience (randomised by this app)",
  listing: "Marketplace listing copy",
  search_ads: "Search ads",
  reminders: "Reminder messages (holdout)",
  platform_assortment: "Platform assortment",
  other: "Other",
};
export const EXPERIMENT_STATUSES = ["draft", "running", "completed", "stopped"] as const;

export const label = (map: Record<string, string>, code: string | null | undefined) =>
  code == null ? "Not provided" : (map[code] ?? code);
