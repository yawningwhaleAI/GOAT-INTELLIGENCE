/**
 * Product catalogue and APPROVED-CONTENT SEED.
 *
 * Every claim a customer sees comes from here (copied into the `products.content`
 * column at seed time, then editable by admins in Dashboard -> Content).
 *
 * Rules followed when writing this placeholder content:
 *  - Facts come only from GOAT's brand brief [B]: product names, sizes, MRPs, and the
 *    positioning "rice-protein and peptide bond-repair technology".
 *  - Usage steps are generic wash-routine instructions, not efficacy claims.
 *  - Where the brief is silent (leave-on time, mask frequency) the copy points the
 *    customer to the pack instead of inventing a number.
 *  - No clinical, medical or guaranteed-result claims.
 * Status is 'placeholder_pending_approval' until GOAT's brand/regulatory team signs off.
 */
import type { Concern } from "@/lib/domain";

export type ProductContent = {
  positioning: string;
  routineRole: string;
  howToUse: string[];
  frequency: string;
  cautions: string[];
  pairsWith: { productId: string; why: string }[];
};

export type CatalogProduct = {
  id: string;
  name: string;
  category: "shampoo" | "conditioner" | "mask";
  sizeLabel: string;
  sizeMl: number;
  mrpInr: number;
  designedFor: Concern[];
  description: string;
  content: ProductContent;
};

const STANDARD_CAUTIONS = [
  "For external use only.",
  "Avoid contact with eyes. If contact occurs, rinse with water.",
  "Stop using the product if irritation occurs, and consult a doctor if it persists.",
];

export const CATALOG: CatalogProduct[] = [
  {
    id: "bond-repair-shampoo",
    name: "Bond Repair Shampoo",
    category: "shampoo",
    sizeLabel: "250 ml",
    sizeMl: 250,
    mrpInr: 599,
    designedFor: ["hair_damage", "weak_brittle"],
    description: "GOAT's shampoo with rice-protein and peptide bond-repair technology.",
    content: {
      positioning: "Made with GOAT's rice-protein and peptide bond-repair technology.",
      routineRole: "Step 1 of your wash routine: cleanse.",
      howToUse: [
        "Wet your hair thoroughly.",
        "Take a small amount and massage it into your scalp and lengths until it lathers.",
        "Rinse well with water.",
      ],
      frequency: "Use whenever you wash your hair.",
      cautions: STANDARD_CAUTIONS,
      pairsWith: [
        { productId: "bond-repair-conditioner", why: "The conditioner is the second step of the same Bond Repair routine." },
        { productId: "bond-repair-mask", why: "The mask is an optional extra step from the same Bond Repair range." },
      ],
    },
  },
  {
    id: "bond-repair-conditioner",
    name: "Bond Repair Conditioner",
    category: "conditioner",
    sizeLabel: "200 ml",
    sizeMl: 200,
    mrpInr: 549,
    designedFor: ["hair_damage", "weak_brittle", "dry_frizzy"],
    description: "The conditioner step of GOAT's Bond Repair routine.",
    content: {
      positioning: "The conditioner step of GOAT's Bond Repair routine.",
      routineRole: "Step 2 of your wash routine: condition, after shampoo.",
      howToUse: [
        "After shampooing, gently squeeze excess water from your hair.",
        "Apply to the mid-lengths and ends. Avoid the roots.",
        "Leave on for the time stated on your pack, then rinse well.",
      ],
      frequency: "Use after every shampoo.",
      cautions: STANDARD_CAUTIONS,
      pairsWith: [{ productId: "bond-repair-shampoo", why: "Use after the Bond Repair Shampoo as step 2 of the routine." }],
    },
  },
  {
    id: "rosemary-hairfall-shampoo",
    name: "Rosemary Hairfall Shampoo",
    category: "shampoo",
    sizeLabel: "250 ml",
    sizeMl: 250,
    mrpInr: 549,
    designedFor: ["hair_fall"],
    description: "GOAT's rosemary shampoo for customers focused on hair fall.",
    content: {
      positioning: "GOAT's rosemary shampoo, made for people focused on hair fall.",
      routineRole: "Step 1 of your wash routine: cleanse.",
      howToUse: [
        "Wet your hair thoroughly.",
        "Massage a small amount into your scalp with your fingertips, then work it through your lengths.",
        "Rinse well with water.",
      ],
      frequency: "Use whenever you wash your hair.",
      cautions: STANDARD_CAUTIONS,
      pairsWith: [{ productId: "bond-repair-conditioner", why: "A conditioner step can follow any GOAT shampoo." }],
    },
  },
  {
    id: "anti-dandruff-shampoo",
    name: "Anti-Dandruff Shampoo",
    category: "shampoo",
    sizeLabel: "250 ml",
    sizeMl: 250,
    mrpInr: 499,
    designedFor: ["dandruff"],
    description: "GOAT's shampoo for customers dealing with dandruff.",
    content: {
      positioning: "GOAT's shampoo for people dealing with dandruff.",
      routineRole: "Step 1 of your wash routine: cleanse the scalp.",
      howToUse: [
        "Wet your hair and scalp thoroughly.",
        "Massage into your scalp and follow the directions on your pack.",
        "Rinse well with water.",
      ],
      frequency: "Follow the frequency printed on your pack.",
      cautions: STANDARD_CAUTIONS,
      pairsWith: [],
    },
  },
  {
    id: "bond-repair-mask",
    name: "Bond Repair Hair Mask",
    category: "mask",
    sizeLabel: "200 ml",
    sizeMl: 200,
    mrpInr: 699,
    designedFor: ["hair_damage", "dry_frizzy", "weak_brittle"],
    description: "The mask from GOAT's Bond Repair range.",
    content: {
      positioning: "The mask from GOAT's Bond Repair range, made with rice-protein and peptide bond-repair technology.",
      routineRole: "Optional step after shampoo, on the days your pack suggests.",
      howToUse: [
        "After shampooing, squeeze excess water from your hair.",
        "Apply evenly through the mid-lengths and ends.",
        "Leave on for the time stated on your pack, then rinse thoroughly.",
      ],
      frequency: "Follow the frequency printed on your pack.",
      cautions: STANDARD_CAUTIONS,
      pairsWith: [{ productId: "bond-repair-shampoo", why: "Use after the Bond Repair Shampoo." }],
    },
  },
];

/** General hair-care tips shown by concern. Habit advice only; no product claims. Editable. */
export const CONCERN_TIPS: Record<Concern, { title: string; body: string }[]> = {
  hair_damage: [
    { title: "Go easy on heat", body: "Let hair dry partly before using heat tools, and use the lowest heat setting that works for you." },
    { title: "Detangle gently", body: "Use a wide-tooth comb on damp hair and start from the ends, working upwards." },
  ],
  weak_brittle: [
    { title: "Avoid tight styles", body: "Very tight ponytails and buns pull on the hair. Alternate how you tie your hair." },
    { title: "Detangle gently", body: "Use a wide-tooth comb on damp hair and start from the ends, working upwards." },
  ],
  dry_frizzy: [
    { title: "Pat, don't rub", body: "Pat hair dry with a soft towel instead of rubbing it." },
    { title: "Rinse with lukewarm water", body: "Very hot water can leave hair feeling drier. Lukewarm water is gentler." },
  ],
  hair_fall: [
    { title: "Shedding is normal", body: "Losing some hair every day is normal. If you notice sudden, patchy or heavy hair loss, please consult a dermatologist." },
    { title: "Be gentle when wet", body: "Hair is more fragile when wet. Avoid brushing it roughly straight after washing." },
  ],
  dandruff: [
    { title: "See a professional if it persists", body: "If flaking continues, or your scalp is red, itchy or sore, please consult a dermatologist." },
    { title: "Rinse thoroughly", body: "Make sure no product is left on your scalp after washing." },
  ],
  lack_of_shine: [
    { title: "Rinse thoroughly", body: "Product left in the hair can make it look dull. Rinse until the water runs clear." },
  ],
  other: [
    { title: "Tell us more", body: "You can describe your concern in your feedback so GOAT can learn what you need." },
  ],
};

export const getCatalogProduct = (id: string) => CATALOG.find((p) => p.id === id);
