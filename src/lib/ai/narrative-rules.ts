/**
 * Deterministic narrative ("rules-v1"): turns a statistical finding into implication, action,
 * experiment, metrics and limitations. Contains NO statistics of its own; numbers live only in the
 * server-rendered observation. Used in demo mode and as the fallback if Claude is unavailable.
 */
import type { Finding } from "./findings";

export type Narrative = {
  implication: string;
  recommendation: string;
  experiment: string;
  success_metrics: string[];
  limitations: string;
};

const BASE_LIMITS =
  "Feedback comes from customers who chose to answer (self-selection), mostly those who opted into a reminder. Satisfaction is self-reported. A difference between segments is an association, not proof of cause.";

export function narrativeFor(f: Finding): Narrative {
  const c = f.context;
  switch (f.type) {
    case "satisfaction_gap": {
      const lower = c.direction === "lower";
      if (c.dimension === "primary_concern") {
        return lower
          ? {
              implication: `${c.productName}'s current communication may set expectations that fit some concerns better than ${c.valueLabel.toLowerCase()}. These customers may be buying it for a need the product is not positioned for, or may need different usage guidance.`,
              recommendation: `Review how ${c.productName} is described to customers who choose "${c.valueLabel}" — on the product page, listing title and in the QR routine — and read their verbatim feedback before changing anything.`,
              experiment: `For customers selecting "${c.valueLabel}" in the QR journey, test a routine page that explains where ${c.productName} fits for this concern (and what to pair it with) against the current page. On marketplaces, test a listing variant that sets clearer expectations for this concern.`,
              success_metrics: ["Satisfaction for this concern segment (QR feedback)", "Share of 'no difference yet' answers", "Product-page conversion (platform data)", "Return/complaint rate (CX data)"],
              limitations: `${BASE_LIMITS} Concern is self-selected at scan time; customers may hold several concerns.`,
            }
          : {
              implication: `${c.productName} appears to land especially well with customers focused on ${c.valueLabel.toLowerCase()}. This segment may be a strong acquisition audience.`,
              recommendation: `Use language from this segment's positive feedback (after compliance review) in creatives and listings aimed at ${c.valueLabel.toLowerCase()} searches.`,
              experiment: `Run a creative test targeting "${c.valueLabel.toLowerCase()}" need-terms with review-derived copy versus current copy.`,
              success_metrics: ["Click-through and conversion on need-term ads", "Cost per order", "Satisfaction of new customers in this segment"],
              limitations: BASE_LIMITS,
            };
      }
      if (c.dimension === "ease_of_use") {
        return {
          implication: `Usage experience moves with satisfaction for ${c.productName}. If people find the routine hard to follow, they may not use the product as intended, and rate it lower.`,
          recommendation: `Clarify ${c.productName}'s usage instructions (order of steps, amount, leave-on time from the approved pack copy) in the QR routine and the listing FAQ.`,
          experiment: `A/B test a step-by-step visual routine against the current text instructions in the QR journey for ${c.productName}.`,
          success_metrics: ["Share answering 'difficult' or 'okay' for ease of use", "Satisfaction among respondents", "Usage-confusion theme share in feedback"],
          limitations: `${BASE_LIMITS} Ease and satisfaction are reported in the same survey, so each can colour the other.`,
        };
      }
      if (c.dimension === "usage_duration") {
        return {
          implication: `Customers who answer early rate ${c.productName} ${c.direction}. Expectations about how quickly results appear may be shaping satisfaction.`,
          recommendation: `Set time expectations in the routine and listing using only approved wording, and consider timing the feedback reminder later for this product.`,
          experiment: `Test reminder timing (earlier vs later after the scan) for ${c.productName} and compare satisfaction and 'too early to tell' answers.`,
          success_metrics: ["Satisfaction by usage duration", "Share of 'too early to tell'", "Feedback response rate"],
          limitations: BASE_LIMITS,
        };
      }
      if (c.dimension === "channel") {
        return {
          implication: `Customers whose ${c.productName} came from ${c.valueLabel} stock rate it ${c.direction}. Channel shoppers may differ in expectations, price sensitivity or delivery experience.`,
          recommendation: `Read ${c.valueLabel} verbatims for price, availability and expectation themes; compare listing content and price on that platform with GOAT's own site.`,
          experiment: `Test a listing content update on ${c.valueLabel} (routine-led images, clear usage) and compare against other platforms over the same period.`,
          success_metrics: ["Satisfaction by channel", "Repurchase intent by channel", "Platform conversion and discount depth (platform data)"],
          limitations: `${BASE_LIMITS} Channel is taken from the QR code on the pack (where stock was sent), not a verified purchase record.`,
        };
      }
      return {
        implication: `Satisfaction with ${c.productName} differs for customers with ${c.valueLabel.toLowerCase()} hair (${c.dimensionLabel.toLowerCase()}). Their hair may need different usage guidance.`,
        recommendation: `Review verbatim feedback from this segment and check whether the routine guidance covers their hair profile.`,
        experiment: `Test profile-specific routine tips (from approved content) for this segment against the standard routine.`,
        success_metrics: ["Satisfaction in this segment", "Ease-of-use answers", "Repurchase intent"],
        limitations: BASE_LIMITS,
      };
    }
    case "negative_theme":
      return themeNarrative(c.theme, c.productName);
    case "emerging_theme":
      if (c.watch === "yes") return {
        implication: `This complaint is rising, but the sample is still too small to rule out chance. Some issues (packaging, safety) are worth checking before they reach significance, because checking is cheap and waiting is not.`,
        recommendation: `Do a quick operational check: look at batch codes, supplier changes and channel mix since ${c.recentFrom}, and re-read the verbatims. Do not change messaging on this evidence alone.`,
        experiment: `No experiment. Keep watching; the dashboard will promote this to a confirmed finding if the rise holds.`,
        success_metrics: [`Weekly share of feedback raising "${c.themeLabel.toLowerCase()}"`, "CX tickets for this issue"],
        limitations: `${BASE_LIMITS} Not statistically significant after correcting for the number of themes tested.`,
      };
      return {
        implication: `A complaint that was rare has become more frequent recently. That pattern often points to a specific change: a production batch, a supplier, a listing, or a channel.`,
        recommendation: `Investigate now: match complaint dates against batch numbers, packaging suppliers, launch dates and channel mix since ${c.recentFrom}. Brief CX to log batch codes when customers report this.`,
        experiment: `No experiment yet. First confirm the root cause; then track whether the theme falls back after the fix.`,
        success_metrics: [`Weekly share of feedback raising "${c.themeLabel.toLowerCase()}"`, "CX tickets for this issue", "Satisfaction for affected products"],
        limitations: `${BASE_LIMITS} Recent windows hold less feedback, so a few extra reports can move the rate.`,
      };
    case "safety_signal":
      return {
        implication: "Possible adverse reactions must be reviewed by a person regardless of volume. This is a customer-safety and regulatory matter before it is a marketing one.",
        recommendation: "Route every report to the CX/safety owner for individual follow-up (with consent), record batch codes, and check against GOAT's adverse-event procedure. Do not use these reports in any marketing analysis until reviewed.",
        experiment: "Not an experiment. Track review completion and outcome per report.",
        success_metrics: ["Reports reviewed within 48 hours", "Reports with batch code captured", "Confirmed vs unconfirmed reactions"],
        limitations: "The classifier flags keywords such as 'itchy' or 'redness'; it cannot judge whether the product caused a reaction. Some reports may be unrelated.",
      };
    case "intent_gap":
      return {
        implication: `Stated repurchase intent is ${c.direction} for ${c.channelLabel} customers. Price expectations or delivery experience on that channel may differ.`,
        recommendation: `Compare ${c.channelLabel} verbatims for price and availability themes. Check realised discount depth and stock availability on that platform before changing price.`,
        experiment: `Test value communication (e.g., routine or duo framing) on ${c.channelLabel} rather than a deeper discount, judged on contribution per order.`,
        success_metrics: ["Repurchase intent by channel", "Actual repeat purchase (requires platform/order data)", "Contribution per order"],
        limitations: `${BASE_LIMITS} Intent is not behaviour; verify with real repeat data when platform analytics are connected.`,
      };
    case "experiment_readout":
      return c.significant === "yes"
        ? {
            implication: "The routine-education variant is associated with more conditioner co-registration in this randomised test.",
            recommendation: "Review with the team before rolling out: check the effect holds across channels and that the conditioner suggestion did not reduce satisfaction.",
            experiment: "Continue to the planned end date, then run a holdout after roll-out to confirm the effect persists.",
            success_metrics: ["Conditioner co-registration (QR proxy)", "Conditioner units per 100 shampoo units (order data)", "Incremental contribution per order versus control"],
            limitations: "QR co-registration is a proxy for conditioner purchase, not a sale. A higher attach rate is not proof of incremental profit.",
          }
        : {
            implication: "The routine-education variant raises engagement with the conditioner information, but the effect on conditioner co-registration is not yet distinguishable from chance.",
            recommendation: "Keep the experiment running to its planned sample; do not declare a result or roll out on engagement alone.",
            experiment: "Continue as designed. Pre-register the decision rule (minimum detectable effect and end date) in the experiment record.",
            success_metrics: ["Conditioner co-registration (QR proxy)", "Conditioner info-view rate", "Conditioner units per 100 shampoo units (order data)"],
            limitations: "Only exposures older than the measurement window count towards conversion. QR co-registration is a proxy, not a sale.",
          };
    case "attach_proxy":
      return {
        implication: "Most shampoo customers do not register a conditioner. If the conditioner is part of the intended routine, there is room to explain it better.",
        recommendation: "Make the conditioner's role in the routine clear (using approved wording), without hard selling, and measure true attachment with order data.",
        experiment: "Use the in-product conditioner-education experiment; add the Repair Duo versus standalone comparison on marketplaces.",
        success_metrics: ["Conditioner units per 100 shampoo units (order data)", "Conditioner co-registration (QR proxy)", "Contribution per order"],
        limitations: "Only customers who scan both packs are counted. Many conditioner buyers never scan. This understates true attachment.",
      };
  }
}

function themeNarrative(theme: string, product: string): Narrative {
  const T: Record<string, Omit<Narrative, "limitations">> = {
    conditioner_routine: {
      implication: `Customers are unsure how the conditioner fits into the ${product} routine (order of steps, roots or not, leave-on time).`,
      recommendation: "Add a clear step order and leave-on guidance (from approved pack copy) to the QR routine and listing FAQs. Specify how the mask and conditioner relate.",
      experiment: "Test a visual 'step 1 → step 2' routine card against the current text in the QR journey.",
      success_metrics: ["Conditioner-routine theme share", "Ease-of-use answers", "Conditioner co-registration (QR proxy)"],
    },
    usage_confusion: {
      implication: `Instructions for ${product} are not landing. Customers who use a product wrongly are less likely to see results.`,
      recommendation: "Rewrite usage copy in plain steps with amount and frequency taken from approved pack copy; make the pack text legible.",
      experiment: "Test a short how-to visual or video in the QR journey against text-only instructions.",
      success_metrics: ["Usage-confusion theme share", "Ease-of-use answers", "Satisfaction"],
    },
    fragrance: {
      implication: `Opinions on ${product}'s fragrance are split. It is a reason to like the product for some and a reason to stop for others.`,
      recommendation: "Describe fragrance strength honestly on listings so expectations match; feed split opinions into the next formulation review.",
      experiment: "Test a listing line describing the fragrance profile and track fragrance complaints from new customers.",
      success_metrics: ["Fragrance complaint share", "Fragrance mentions in 'liked most'", "Repurchase intent"],
    },
    packaging: {
      implication: `Packaging problems for ${product} damage the first experience before the product is even used.`,
      recommendation: "Pull batch codes and supplier records for affected packs; brief logistics and the platform teams; check transit packing.",
      experiment: "After the fix, compare packaging complaint rates for new batches against previous ones.",
      success_metrics: ["Packaging complaint share", "CX tickets for leakage/breakage", "Satisfaction"],
    },
    price_value: {
      implication: `Price is a recurring objection for ${product}, especially where shoppers compare with cheaper options on the same app.`,
      recommendation: "Explain value (routine, pack life) rather than deepening discounts; keep discounts within the agreed guardrail and judge any price test on contribution.",
      experiment: "Test value framing (routine/duo) versus a time-boxed price test, judged on contribution per order, not units.",
      success_metrics: ["Price-theme share", "Repurchase intent", "Contribution per order (finance data)"],
    },
    frizz_expectations: {
      implication: `Customers buying ${product} for frizz are not getting what they expected.`,
      recommendation: "Make the product's intended need explicit in listings; guide frizz-focused customers to the routine step that fits them, using approved claims only.",
      experiment: "Test a frizz-specific routine variant for customers who choose 'dry & frizzy' in the QR journey.",
      success_metrics: ["Satisfaction among dry & frizzy customers", "Frizz complaint share", "Product-page conversion on frizz terms"],
    },
    hair_fall_expectations: {
      implication: `Customers expect visible hair-fall change quickly; when it doesn't come, they lose confidence.`,
      recommendation: "Set realistic time expectations with approved wording, and point people with sudden or heavy hair loss to a dermatologist.",
      experiment: "Test a later feedback reminder and an expectations note in the routine.",
      success_metrics: ["Hair-fall expectation complaints", "'Too early to tell' share", "Satisfaction"],
    },
    dandruff_efficacy: {
      implication: `A meaningful share of ${product} customers report dandruff persisting. This matches the product's weaker rating and repeat in the brand brief.`,
      recommendation: "Share these themes with product development; review usage directions; consider whether this SKU belongs in growth channels.",
      experiment: "Test clearer usage directions (contact time per pack copy) for this SKU in the QR journey.",
      success_metrics: ["Dandruff-efficacy complaints", "Satisfaction", "Repurchase intent"],
    },
    expectation_gap: {
      implication: `Results arrive slower than ${product} customers expected. Messaging may be over-promising relative to experience.`,
      recommendation: "Audit claims and creatives for implied speed of results; align with approved wording.",
      experiment: "Test expectation-setting copy on the listing and in the routine.",
      success_metrics: ["Expectation-gap theme share", "Satisfaction", "Returns/complaints"],
    },
    texture_lather: {
      implication: `Some customers read low lather as 'not cleaning'.`,
      recommendation: "Explain in the routine how much to use and that lower foam is expected (if approved by the brand).",
      experiment: "Test a one-line lather explanation in the routine.",
      success_metrics: ["Lather complaints", "Ease of use", "Satisfaction"],
    },
  };
  const n = T[theme] ?? {
    implication: `This complaint recurs for ${product}.`,
    recommendation: "Read the verbatims and assign an owner to investigate.",
    experiment: "Define after investigation.",
    success_metrics: ["Theme share over time"],
  };
  return { ...n, limitations: "Theme labels come from an automated classifier and can mislabel some comments; check the verbatims before acting." };
}
