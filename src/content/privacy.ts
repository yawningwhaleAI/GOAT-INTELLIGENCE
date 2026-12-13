/**
 * Consent wording and privacy-notice configuration.
 * Each consent text is versioned; consent_records store the exact version a customer saw.
 * To change wording: add a NEW version (never edit a published one) and point CURRENT_CONSENT at it.
 * Contact details are placeholders that GOAT must replace before launch.
 */
export const CONSENT_TEXTS = [
  {
    version: "personalisation@2026-07-01",
    consentType: "personalisation" as const,
    effectiveFrom: "2026-07-01",
    body:
      "I agree that GOAT may use the answers I give here (my hair concern, hair profile and the product I scanned) to show me a usage routine and to understand, in aggregate, what customers need. I can skip any optional question.",
  },
  {
    version: "follow_up_reminders@2026-07-01",
    consentType: "follow_up_reminders" as const,
    effectiveFrom: "2026-07-01",
    body:
      "Optional: send me one reminder about 3 weeks from now asking how the product is working for me. I can withdraw at any time.",
  },
  {
    version: "marketing_tips@2026-07-01",
    consentType: "marketing_tips" as const,
    effectiveFrom: "2026-07-01",
    body:
      "Optional: send me occasional hair-care tips and news about GOAT products. I can withdraw at any time.",
  },
];

export const CURRENT_CONSENT = {
  personalisation: "personalisation@2026-07-01",
  follow_up_reminders: "follow_up_reminders@2026-07-01",
  marketing_tips: "marketing_tips@2026-07-01",
} as const;

export const consentText = (version: string) => CONSENT_TEXTS.find((c) => c.version === version);

/** Brand-configurable privacy notice. PLACEHOLDERS: replace before production. */
export const PRIVACY_NOTICE = {
  controllerName: "GOAT (brand legal entity name — to be configured)",
  grievanceOfficer: "Grievance Officer (name — to be configured)",
  contactEmail: "privacy@example.com (placeholder)",
  lastUpdated: "2026-07-01",
  retention:
    "Journey answers and feedback are kept for up to 24 months after your last interaction, then deleted or irreversibly anonymised (proposed policy — to be confirmed by GOAT).",
  whatWeCollect: [
    "A random identifier stored on your device so you can come back to your routine. It is not linked to your name.",
    "The product you scanned, the QR code it came from, and when you scanned it.",
    "Your hair concern and the optional hair-profile answers you choose to give.",
    "Your feedback, if you choose to give it.",
    "Your email or phone number ONLY if you ask for reminders or tips, and choose to share one.",
  ],
  whatWeDoNotDo: [
    "We do not ask for your name.",
    "We do not treat a QR scan as proof that you bought the product.",
    "We do not offer rewards in exchange for positive feedback.",
    "We do not show your contact details to the teams who analyse feedback.",
  ],
};
