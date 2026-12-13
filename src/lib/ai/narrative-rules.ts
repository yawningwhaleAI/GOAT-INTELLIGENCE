/**
 * Deterministic narrative ("rules-v1"). Turns a statistical finding into the four layers the product
 * keeps separate:
 *   observed fact          -> rendered by findings.ts from the numbers (not here)
 *   pattern                -> what the available data shows, in words, without new numbers
 *   hypothesis             -> a possible explanation, always hedged ("may", "might")
 *   recommended experiment -> how to test the hypothesis
 * plus next action, success metrics and limitations. Contains NO statistics and NO causal or efficacy claims:
 * subjective feedback describes experience; it cannot show that a product works or what caused a difference.
 * Used in demo mode and as the fallback if Claude is unavailable.
 */
import type { Finding } from "./findings";

export type Narrative = {
  pattern: string;
  hypothesis: string;
  recommended_experiment: string;
  next_action: string;
  success_metrics: string[];
  limitations: string;
};

const BASE_LIMITS =
  "Feedback comes from customers who chose to answer (self-selection), mostly those who opted into a check-in. Satisfaction is self-reported. A difference between segments is an association, not evidence of cause or of product efficacy.";

export function narrativeFor(f: Finding): Narrative {
  const n = baseNarrative(f);
  if (f.context.watch === "yes" && f.type === "satisfaction_gap") {
    return {
      ...n,
      pattern: `${n.pattern.replace(/, and the gap remains after correcting for the number of segments tested\./, ".")} The gap narrowly misses significance after correcting for the number of segments tested.`,
      next_action: `Treat as an early signal: ${n.next_action.charAt(0).toLowerCase()}${n.next_action.slice(1)} Re-check when more feedback arrives before committing budget.`,
      limitations: `${n.limitations} Not statistically significant after multiple-comparison correction.`,
    };
  }
  return n;
}

function baseNarrative(f: Finding): Narrative {
  const c = f.context;
  switch (f.type) {
    case "satisfaction_gap": {
      const lower = c.direction === "lower";
      if (c.dimension === "primary_concern" || c.dimension === "secondary_concern") {
        return lower
          ? {
              pattern: `Within ${c.productName} feedback, respondents who chose "${c.valueLabel}" report lower satisfaction than other ${c.productName} respondents, and the gap remains after correcting for the number of segments tested.`,
              hypothesis: `Customers choosing "${c.valueLabel}" may expect a benefit that ${c.productName} is not positioned for, or may need different routine guidance.`,
              recommended_experiment: `For customers selecting "${c.valueLabel}" in the QR journey, test a routine page that explains where ${c.productName} fits for this concern against the current page; on marketplaces, test listing copy that sets clearer expectations for this concern.`,
              next_action: `Read this segment's verbatims, then review how ${c.productName} is described on the listing and in the QR routine for this concern.`,
              success_metrics: ["Satisfaction for this concern segment (feedback)", "Share of 'no difference yet' answers (feedback)", "Product-page conversion (platform console)"],
              limitations: `${BASE_LIMITS} Concern is self-selected at scan time; customers may hold several concerns.`,
            }
          : {
              pattern: `Within ${c.productName} feedback, respondents who chose "${c.valueLabel}" report higher satisfaction than other ${c.productName} respondents.`,
              hypothesis: `${c.productName}'s current positioning may match what customers with this concern are looking for; they may be a strong audience for need-term search.`,
              recommended_experiment: `Test need-term ads for "${c.valueLabel.toLowerCase()}" using approved, review-derived language against current copy.`,
              next_action: "Collect the segment's own words from positive feedback for the brand and compliance teams to review.",
              success_metrics: ["Click-through and conversion on need-term ads (ads console)", "Cost per order", "Satisfaction of new customers in this segment (feedback)"],
              limitations: BASE_LIMITS,
            };
      }
      if (c.dimension === "ease_of_use") {
        return {
          pattern: `${c.productName} respondents who rated the routine "${c.valueLabel.toLowerCase()}" to use also report ${c.direction} satisfaction.`,
          hypothesis: "People who find the routine hard to follow may not be using the product as directed, which might colour how they rate it.",
          recommended_experiment: `Test a step-by-step visual routine against the current text instructions for ${c.productName} in the QR journey.`,
          next_action: `Check ${c.productName}'s usage instructions (step order, amount, leave-on time from approved pack copy) in the routine and listing FAQ.`,
          success_metrics: ["Share answering 'difficult' or 'okay' for ease of use (feedback)", "Satisfaction among respondents (feedback)", "Usage-confusion theme share (feedback)"],
          limitations: `${BASE_LIMITS} Ease and satisfaction are answered in the same survey, so each can colour the other.`,
        };
      }
      if (c.dimension === "usage_duration") {
        return {
          pattern: `${c.productName} respondents at this stage of use report ${c.direction} satisfaction than others.`,
          hypothesis: "Expectations about how quickly customers notice a difference may be shaping early ratings.",
          recommended_experiment: `Test a later feedback check-in for ${c.productName} and compare 'too early to tell' answers and satisfaction.`,
          next_action: "Review expectation-setting wording in the routine and listing (approved wording only).",
          success_metrics: ["Satisfaction by usage duration (feedback)", "Share of 'too early to tell' (feedback)", "Check-in response rate (engagement)"],
          limitations: BASE_LIMITS,
        };
      }
      if (c.dimension === "channel") {
        return {
          pattern: `Respondents whose ${c.productName} pack came from ${c.valueLabel} stock report ${c.direction} satisfaction than respondents from other stock channels.`,
          hypothesis: `Shoppers on ${c.valueLabel} may differ in expectations, price sensitivity or delivery experience.`,
          recommended_experiment: `Test a routine-led listing update on ${c.valueLabel} and compare with other platforms over the same period.`,
          next_action: `Read ${c.valueLabel} verbatims for price, availability and expectation themes; compare listing content with GOAT's own site.`,
          success_metrics: ["Satisfaction by channel (feedback)", "Platform conversion and discount depth (platform console)"],
          limitations: `${BASE_LIMITS} Channel comes from the QR code on the pack (where stock was shipped), not a verified purchase record.`,
        };
      }
      return {
        pattern: `Satisfaction with ${c.productName} differs for respondents in the "${c.valueLabel}" group (${c.dimensionLabel.toLowerCase()}).`,
        hypothesis: "This group may differ in expectations or usage; the difference might also reflect who chose to answer.",
        recommended_experiment: "No experiment until the verbatims suggest a testable explanation.",
        next_action: "Read the group's verbatims before acting.",
        success_metrics: ["Satisfaction in this group (feedback)"],
        limitations: BASE_LIMITS,
      };
    }
    case "negative_theme":
      return themeNarrative(c.theme, c.productName);
    case "emerging_theme":
      if (c.watch === "yes") return {
        pattern: `Complaints about "${c.themeLabel.toLowerCase()}" are more frequent recently than in the earlier window, but the rise is not significant after correcting for the number of themes tested.`,
        hypothesis: "This may be chance, or an early sign of a specific change (a batch, supplier, listing or channel). Checking is cheap; waiting may not be.",
        recommended_experiment: "No experiment. Keep watching; the engine promotes this to a confirmed pattern if the rise holds.",
        next_action: `Do a quick operational check: batch codes, supplier changes and channel mix since ${c.recentFrom}; re-read the verbatims. Do not change messaging on this evidence alone.`,
        success_metrics: [`Weekly share of feedback raising "${c.themeLabel.toLowerCase()}" (feedback)`, "CX tickets for this issue"],
        limitations: `${BASE_LIMITS} Not statistically significant after multiple-comparison correction.`,
      };
      return {
        pattern: `A complaint that was rare has become more frequent in recent feedback, and the rise holds after correcting for the number of themes tested.`,
        hypothesis: "A specific change, such as a production batch, a supplier, a listing or a channel, might be behind the rise.",
        recommended_experiment: "No experiment yet. First confirm the root cause; then track whether the theme falls back after the fix.",
        next_action: `Investigate: match complaint dates against batch numbers, packaging suppliers, launch dates and channel mix since ${c.recentFrom}. Brief CX to log batch codes.`,
        success_metrics: [`Weekly share of feedback raising "${c.themeLabel.toLowerCase()}" (feedback)`, "CX tickets for this issue"],
        limitations: `${BASE_LIMITS} Recent windows hold less feedback, so a few extra reports can move the rate.`,
      };
    case "safety_signal":
      return {
        pattern: "A small number of comments mention itching, redness or irritation.",
        hypothesis: "Some of these may be adverse reactions and some may be unrelated; only individual review can tell.",
        recommended_experiment: "Not an experiment. Track review completion and outcome per report.",
        next_action: "Route every report to the CX/safety owner for individual follow-up (with consent), record batch codes, and follow GOAT's adverse-event procedure. Keep these reports out of marketing analysis until reviewed.",
        success_metrics: ["Reports reviewed within 48 hours", "Reports with batch code captured"],
        limitations: "The classifier flags keywords such as 'itchy' or 'redness'; it cannot judge whether the product was involved.",
      };
    case "intent_gap":
      return {
        pattern: `${c.channelLabel} respondents state ${c.direction} repurchase intent than respondents from other stock channels.`,
        hypothesis: `Price expectations or delivery experience on ${c.channelLabel} may differ.`,
        recommended_experiment: `Test value communication (routine framing) on ${c.channelLabel} rather than a deeper discount, judged on contribution per order.`,
        next_action: `Compare ${c.channelLabel} verbatims for price and availability themes; check realised discount depth and availability before changing price.`,
        success_metrics: ["Stated intent by channel (feedback)", "Verified repeat orders (behaviour; needs per-group coupon codes)", "Contribution per order"],
        limitations: `${BASE_LIMITS} Stated intent is not a purchase. Repeat behaviour is only measured from verified order reports.`,
      };
    case "experiment_readout":
      return c.significant === "yes"
        ? {
            pattern: "In this randomised test, the test arm shows more of the primary outcome than control.",
            hypothesis: "The variant may make the next step clearer; whether that carries through to purchases is unknown from QR data.",
            recommended_experiment: "Continue to the planned end date; confirm any behaviour effect through verified order data or the reminder holdout.",
            next_action: "Review with the team before rolling out; check that satisfaction did not fall in the test arm.",
            success_metrics: ["Primary KPI by arm", "Satisfaction by arm (feedback)", "Conditioner attach in verified orders (behaviour)"],
            limitations: "Later QR scans are an engagement proxy, not a sale. A higher attach proxy is not evidence of incremental profit.",
          }
        : {
            pattern: c.infoSignificant === "yes"
              ? "The test arm opens the conditioner information more often than control, but later conditioner scans look similar in both arms."
              : "Neither engagement with the conditioner information nor later conditioner scans differ clearly between the arms so far.",
            hypothesis: "The messaging may raise attention without changing what customers go on to do, or the effect may be too small to see at this sample size.",
            recommended_experiment: "Continue as designed. Pre-register the decision rule (minimum detectable effect and end date) in the experiment record.",
            next_action: "Do not roll out on engagement alone. Read any behaviour effect only from verified order data.",
            success_metrics: ["Conditioner information opened (engagement)", "Later conditioner QR scan (engagement proxy)", "Conditioner attach in verified orders (behaviour)"],
            limitations: "Only exposures older than the measurement window count towards the later-scan proxy. QR scans are not sales.",
          };
    case "attach_proxy":
      return {
        pattern: "Most shampoo customers do not register a conditioner through the QR journey.",
        hypothesis: "If the conditioner is part of the intended routine, its role may not be clear enough; many conditioner buyers may also simply never scan.",
        recommended_experiment: "Use the in-product conditioner messaging experiment; read marketplace attach through the Blipto duo test and platform reports.",
        next_action: "Keep conditioner messaging clear and optional (approved wording, no hard sell); measure true attach from platform sales reports.",
        success_metrics: ["Conditioner attach per 100 shampoo orders (platform reports)", "Conditioner co-registration (engagement proxy)"],
        limitations: "Only customers who scan both packs are counted. This understates true attachment and is not a sales figure.",
      };
    case "holdout_status":
      return {
        pattern: "Opted-in customers are being split between the reminder arm and a no-reminder holdout, and the split is in line with the planned allocation.",
        hypothesis: "Reminders may increase repeat purchase among opted-in customers; only the holdout comparison with verified orders can show it.",
        recommended_experiment: "This is the experiment. Keep the holdout free of reminders and do not compare scanners with non-scanners.",
        next_action: c.behaviour === "unavailable"
          ? "Ask the Zepkit and Blipto KAMs for one brand-funded coupon code per arm (or repeat reports). Without them the outcome cannot be measured."
          : "Enter verified per-arm order reports as they arrive; read the outcome in the repeat window.",
        success_metrics: ["Verified repeat-order rate per arm (behaviour)", "Reminder delivery and click-through (intent)", "Withdrawal rate by arm"],
        limitations: "Repeat purchase needs a 6–9 month horizon. Until the sample per arm reaches the power target, a non-significant result is not evidence of no effect.",
      };
  }
}

function themeNarrative(theme: string, product: string): Narrative {
  const T: Record<string, Omit<Narrative, "limitations" | "pattern">> = {
    conditioner_routine: {
      hypothesis: `Customers may be unsure how the conditioner fits into the ${product} routine (order of steps, roots or not, leave-on time).`,
      recommended_experiment: "Test a visual 'step 1 → step 2' routine card against the current text in the QR journey.",
      next_action: "Add a clear step order and leave-on guidance (from approved pack copy) to the QR routine and listing FAQ.",
      success_metrics: ["Conditioner-routine theme share (feedback)", "Ease-of-use answers (feedback)"],
    },
    usage_confusion: {
      hypothesis: `The instructions for ${product} may not be landing; customers unsure how to use a product might rate it lower.`,
      recommended_experiment: "Test a short how-to visual in the QR journey against text-only instructions.",
      next_action: "Rewrite usage copy in plain steps with amount and frequency from approved pack copy.",
      success_metrics: ["Usage-confusion theme share (feedback)", "Ease-of-use answers (feedback)"],
    },
    fragrance: {
      hypothesis: `Fragrance strength may suit some ${product} customers and put others off.`,
      recommended_experiment: "Test a listing line describing the fragrance profile and track fragrance complaints from new customers.",
      next_action: "Describe fragrance honestly on listings; share split opinions with the formulation review.",
      success_metrics: ["Fragrance complaint share (feedback)", "Fragrance in 'liked most' (feedback)"],
    },
    packaging: {
      hypothesis: `A packaging problem may be spoiling the first experience of ${product} before it is used.`,
      recommended_experiment: "After any fix, compare packaging complaint rates for new batches against previous ones.",
      next_action: "Pull batch codes and supplier records for affected packs; brief logistics and platform teams.",
      success_metrics: ["Packaging complaint share (feedback)", "CX tickets for leakage/breakage"],
    },
    price_value: {
      hypothesis: `Shoppers may be comparing ${product} with cheaper options on the same app; GOAT is at price parity with its closest peer, so price is unlikely to be a differentiator.`,
      recommended_experiment: "Test value framing (routine, pack life) versus the current listing, judged on contribution per order, not units.",
      next_action: "Explain value rather than deepening discounts; keep discounts within the agreed guardrail.",
      success_metrics: ["Price-theme share (feedback)", "Contribution per order (finance data)"],
    },
    frizz_expectations: {
      hypothesis: `Customers buying ${product} for frizz may expect a benefit it is not positioned for.`,
      recommended_experiment: "Test listing copy and a routine variant that set expectations for dry & frizzy hair.",
      next_action: "Make the intended need explicit in listings; guide frizz-focused customers to the routine step that fits (approved claims only).",
      success_metrics: ["Satisfaction among dry & frizzy respondents (feedback)", "Frizz complaint share (feedback)"],
    },
    hair_fall_expectations: {
      hypothesis: "Customers may expect a visible change in hair fall sooner than they notice one.",
      recommended_experiment: "Test a later feedback check-in and an expectations note in the routine.",
      next_action: "Set realistic expectations with approved wording; point people with sudden or heavy hair loss to a dermatologist.",
      success_metrics: ["Hair-fall expectation complaints (feedback)", "'Too early to tell' share (feedback)"],
    },
    dandruff_efficacy: {
      hypothesis: `Some ${product} customers report that their dandruff persists; usage directions or fit with their scalp condition might play a part.`,
      recommended_experiment: "Test clearer usage directions (contact time per pack copy) for this SKU in the QR journey.",
      next_action: "Share these themes with product development and review usage directions.",
      success_metrics: ["Dandruff complaints (feedback)", "Satisfaction (feedback)"],
    },
    expectation_gap: {
      hypothesis: `Messaging may be implying faster results than ${product} customers notice.`,
      recommended_experiment: "Test expectation-setting copy on the listing and in the routine.",
      next_action: "Audit claims and creatives for implied speed of results; any time-bound claim needs substantiation.",
      success_metrics: ["Expectation-gap theme share (feedback)", "Satisfaction (feedback)"],
    },
    texture_lather: {
      hypothesis: "Some customers may read low lather as 'not cleaning'.",
      recommended_experiment: "Test a one-line lather explanation in the routine.",
      next_action: "Explain in the routine how much to use and what foam to expect (if approved by the brand).",
      success_metrics: ["Lather complaints (feedback)", "Ease of use (feedback)"],
    },
  };
  const n = T[theme] ?? {
    hypothesis: `This complaint recurs for ${product}; its cause is not yet known.`,
    recommended_experiment: "Define after investigation.",
    next_action: "Read the verbatims and assign an owner to investigate.",
    success_metrics: ["Theme share over time (feedback)"],
  };
  return {
    pattern: `This complaint recurs across ${product} written feedback rather than coming from a few customers.`,
    ...n,
    limitations: "Theme labels come from an automated classifier and can mislabel some comments; check the verbatims before acting.",
  };
}
