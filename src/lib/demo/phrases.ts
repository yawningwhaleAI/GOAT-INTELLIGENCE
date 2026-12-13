/**
 * Synthetic free-text phrase bank, keyed by theme and polarity.
 * Written to read like real Indian D2C haircare reviews (some Hinglish, mixed quality).
 * The classifier does NOT import this file; its lexicon is written independently,
 * so classifier accuracy on synthetic data is a meaningful (if optimistic) check.
 */
import type { Theme } from "@/lib/domain";

type Bank = Partial<Record<Theme, string[]>>;

export const POSITIVE: Bank = {
  perceived_repair: [
    "My ends look much less damaged than before.",
    "Hair feels stronger, less breakage when I comb.",
    "After a few washes my colour-treated hair feels healthier.",
    "Noticed fewer split ends after three weeks.",
    "Breakage while combing has reduced a lot.",
    "Hair doesn't snap as easily now, I can see the difference after ironing.",
  ],
  softness_feel: [
    "Hair feels so soft and smooth after washing.",
    "Hair feels really soft, bahut smooth lagte hain.",
    "Love how silky my hair feels.",
    "My hair feels nourished and manageable.",
    "Very smooth texture after wash, easy to detangle.",
  ],
  frizz_expectations: [
    "Frizz is much more under control, even in humidity.",
    "My frizz has calmed down a lot.",
    "Less frizzy on humid days.",
  ],
  hair_fall_expectations: [
    "Hair fall in the shower seems lower than before.",
    "I see less hair on my comb these days.",
  ],
  dandruff_efficacy: [
    "Flakes have reduced noticeably.",
    "Scalp feels cleaner and less flaky.",
  ],
  fragrance: [
    "Love the fragrance, it stays for the whole day.",
    "The smell is so fresh and pleasant.",
    "Fragrance is subtle and nice.",
    "Khushboo bahut acchi hai.",
  ],
  texture_lather: [
    "Good lather even though it's sulphate free.",
    "Nice creamy texture, a little goes a long way.",
  ],
  packaging: ["Packaging looks premium.", "The bottle is easy to use in the shower."],
  price_value: ["Worth the price for the quality.", "Good value considering how long it lasts."],
};

export const NEGATIVE: Bank = {
  frizz_expectations: [
    "It did not help much with my frizz, hair still puffs up.",
    "Still frizzy after drying, expected it to be smoother.",
    "Doesn't control frizz in this humidity at all.",
    "My curls are still frizzy, not much change.",
    "Hair gets frizzy by evening, was hoping for more smoothness.",
  ],
  conditioner_routine: [
    "Not sure if I should use the conditioner every time or only sometimes.",
    "Confused about whether to use conditioner after the mask or instead of it.",
    "How long should the conditioner be left on? The instructions are not clear.",
    "Should conditioner go on the roots too? Didn't understand the routine.",
    "Unclear what order to use the shampoo, conditioner and mask in.",
  ],
  usage_confusion: [
    "The instructions on the bottle are too small to read.",
    "Not sure how often I am supposed to use the mask.",
    "Didn't understand how much product to use each time.",
    "How long to keep it on the scalp? Instructions are confusing.",
  ],
  fragrance: [
    "Fragrance is too strong for me, gives me a headache.",
    "The smell is overpowering, I prefer something milder.",
    "Rosemary smell is too strong, not pleasant.",
    "Smell bahut strong hai, I don't like it.",
  ],
  packaging: [
    "The cap leaked in transit and half the bottle was gone.",
    "Cap leaks every time I keep it on its side.",
    "The flip cap broke within a week.",
    "Bottle leaked inside the delivery bag.",
    "Hard to get the last bit of product out of the tube.",
  ],
  price_value: [
    "Too expensive for the quantity.",
    "Price is high, will wait for a discount before buying again.",
    "Bit pricey compared to other shampoos on the app.",
    "Good product but the price is too much for monthly use.",
  ],
  texture_lather: [
    "Doesn't lather much, I end up using a lot.",
    "Very little foam, feels like it's not cleaning properly.",
  ],
  expectation_gap: [
    "Expected more visible results after a month.",
    "Results are slower than the ads made me expect.",
    "Not seeing the difference I hoped for yet.",
    "Honestly expected a bigger change by now.",
  ],
  hair_fall_expectations: [
    "Hair fall is still the same after three weeks.",
    "No change in hair fall so far.",
    "Still losing a lot of hair when I wash.",
  ],
  dandruff_efficacy: [
    "Dandruff came back within two days of washing.",
    "Flakes are still there, not much improvement.",
    "Didn't help with my dandruff at all.",
  ],
  availability_delivery: [
    "It was out of stock on the app twice.",
    "Couldn't find it in my area on quick delivery.",
    "Delivery took longer than expected.",
  ],
  scalp_irritation: [
    "My scalp felt itchy after using it.",
    "Got some itching and redness on my scalp, stopped using it.",
    "Scalp became itchy and irritated after two washes.",
  ],
  softness_feel: ["Hair feels a bit dry and rough after washing.", "Left my hair feeling straw-like."],
};

/** Neutral / filler phrases so not every text is a clean single-theme sentence. */
export const FILLER = [
  "Overall okay.",
  "Will see how it goes.",
  "Using it for a few weeks now.",
  "",
  "",
  "",
];
