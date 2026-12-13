/**
 * Builds the personalised routine shown after a scan.
 * Uses ONLY approved content (products.content, editable by admins) + general concern tips.
 * It never adds claims of its own. Pure function: easy to test and to snapshot into `routines`.
 */
import { CATALOG, CONCERN_TIPS, type ProductContent } from "@/content/catalog";
import { CONCERN_LABEL, type Concern } from "@/lib/domain";

export type RoutineStep = {
  order: number;
  productId: string | null;
  title: string;
  role: string;
  instructions: string[];
  frequency: string;
  owned: boolean;
};

export type Routine = {
  productId: string;
  productName: string;
  concern: Concern | null;
  positioning: string;
  steps: RoutineStep[];
  /** owned = customer scanned a conditioner; suggested = optional next step shown; none = not shown */
  conditionerStep: "owned" | "suggested" | "none";
  conditionerSuggestion: null | {
    variant: "control" | "test" | null;
    productId: string;
    title: string;
    lines: string[];
    expandedByDefault: boolean;
  };
  maskNote: string | null;
  fitNote: string | null;
  tips: { title: string; body: string }[];
  cautions: string[];
};

type Input = {
  productId: string;
  concern: Concern | null;
  ownedProductIds: string[];
  conditionerEducationVariant: "control" | "test" | null;
  /** Live, admin-edited content. Falls back to the catalogue seed. */
  contentById?: Record<string, ProductContent>;
};

const COND = "bond-repair-conditioner";
const MASK = "bond-repair-mask";

export function buildRoutine(input: Input): Routine {
  const content = (id: string) => input.contentById?.[id] ?? CATALOG.find((p) => p.id === id)!.content;
  const meta = (id: string) => CATALOG.find((p) => p.id === id)!;
  const product = meta(input.productId);
  const owned = new Set([...input.ownedProductIds, input.productId]);
  const steps: RoutineStep[] = [];

  // Step 1 — cleanse
  const ownedShampoo =
    product.category === "shampoo" ? product.id : CATALOG.find((p) => p.category === "shampoo" && owned.has(p.id))?.id;
  if (ownedShampoo) {
    const c = content(ownedShampoo);
    steps.push({ order: 1, productId: ownedShampoo, title: meta(ownedShampoo).name, role: c.routineRole,
      instructions: c.howToUse, frequency: c.frequency, owned: true });
  } else {
    steps.push({ order: 1, productId: null, title: "Your usual shampoo", role: "Step 1 of your wash routine: cleanse.",
      instructions: ["Wash and rinse your hair with your usual shampoo."], frequency: "Whenever you wash your hair.", owned: false });
  }

  // Mask (owned only) — order relative to conditioner is not in the approved content, so we say so.
  let maskNote: string | null = null;
  if (owned.has(MASK)) {
    const c = content(MASK);
    steps.push({ order: steps.length + 1, productId: MASK, title: meta(MASK).name, role: c.routineRole,
      instructions: c.howToUse, frequency: c.frequency, owned: true });
    if (owned.has(COND)) maskNote = "Check your pack for whether to use the mask before, or instead of, your conditioner on mask days.";
  }

  // Conditioner
  let conditionerStep: Routine["conditionerStep"] = "none";
  let conditionerSuggestion: Routine["conditionerSuggestion"] = null;
  if (owned.has(COND)) {
    const c = content(COND);
    steps.push({ order: steps.length + 1, productId: COND, title: meta(COND).name, role: c.routineRole,
      instructions: c.howToUse, frequency: c.frequency, owned: true });
    conditionerStep = "owned";
  } else {
    const pairing = content(product.id).pairsWith.find((x) => x.productId === COND);
    if (pairing && product.category === "shampoo") {
      conditionerStep = "suggested";
      const c = content(COND);
      const test = input.conditionerEducationVariant === "test";
      conditionerSuggestion = {
        variant: input.conditionerEducationVariant,
        productId: COND,
        title: test ? "Where a conditioner fits in your routine" : `Optional next step: ${meta(COND).name}`,
        lines: test
          ? [pairing.why, c.routineRole, ...c.howToUse, "This step is optional. Your routine works with any conditioner you already use."]
          : [pairing.why, "This step is optional."],
        expandedByDefault: test,
      };
    }
  }

  const designedFor = product.designedFor.map((d) => CONCERN_LABEL[d].toLowerCase());
  const fitNote =
    input.concern && input.concern !== "other" && !product.designedFor.includes(input.concern)
      ? `You told us your main concern is ${CONCERN_LABEL[input.concern].toLowerCase()}. ${product.name} is positioned for ${designedFor.join(" and ")}. We'd value hearing how it works for you.`
      : null;

  return {
    productId: product.id,
    productName: product.name,
    concern: input.concern,
    positioning: content(product.id).positioning,
    steps: steps.map((s, i) => ({ ...s, order: i + 1 })),
    conditionerStep,
    conditionerSuggestion,
    maskNote,
    fitNote,
    tips: input.concern ? CONCERN_TIPS[input.concern] : [],
    cautions: content(product.id).cautions,
  };
}
