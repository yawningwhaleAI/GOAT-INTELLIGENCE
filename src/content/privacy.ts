/**
 * Consent wording and privacy-notice configuration.
 * Each consent text is versioned; consent_records store the exact version a customer saw.
 * To change wording: add a NEW version (never edit a published one) and point CURRENT_CONSENT at it.
 * Consents are unbundled and never pre-ticked. Contact details are placeholders GOAT must replace.
 * Nothing here is a claim of legal compliance: GOAT's counsel must review the notice and texts (DPDP Act 2023,
 * DPDP Rules 2025, whose consent and notice obligations phase in to about May 2027).
 */
export const CONSENT_TEXTS = [
  {
    version: "personalisation@2026-07-01",
    consentType: "personalisation" as const,
    effectiveFrom: "2026-07-01",
    body:
      "I agree that GOAT may use my answers (my main hair concern, an optional second concern, an optional pin code) and the product I scanned to show me a usage routine, and to understand in aggregate what customers need. I can skip the optional questions.",
  },
  {
    version: "follow_up_reminders@2026-07-01",
    consentType: "follow_up_reminders" as const,
    effectiveFrom: "2026-07-01",
    body:
      "Optional: send me one message about 3 weeks from now asking how the product is working for me. It will not contain offers. I can withdraw at any time with one tap.",
  },
  {
    version: "marketing_reminders@2026-10-01",
    consentType: "marketing_reminders" as const,
    effectiveFrom: "2026-10-01",
    body:
      "Optional: send me routine tips and a reminder when I may be running low (about 4 weeks after my scan), with a link to the same store I bought from. These are marketing messages. To learn whether reminders are useful, GOAT sends them to a random half of the people who agree; the other half receive none. I can withdraw at any time with one tap.",
  },
];

export const CURRENT_CONSENT = {
  personalisation: "personalisation@2026-07-01",
  follow_up_reminders: "follow_up_reminders@2026-07-01",
  marketing_reminders: "marketing_reminders@2026-10-01",
} as const;
export type ConsentType = keyof typeof CURRENT_CONSENT;
export const CONSENT_LABEL: Record<ConsentType | "marketing_tips", string> = {
  personalisation: "Personalised routine",
  follow_up_reminders: "Feedback check-in",
  marketing_reminders: "Routine tips & reorder reminders (marketing)",
  marketing_tips: "Hair-care tips (legacy, no longer offered)",
};

export const consentText = (version: string) => CONSENT_TEXTS.find((c) => c.version === version);

/** Brand-configurable privacy notice. PLACEHOLDERS: replace before production. */
export const PRIVACY_NOTICE = {
  controllerName: "GOAT (brand legal entity name — to be configured)",
  grievanceOfficer: "Grievance Officer (name — to be configured)",
  contactEmail: "privacy@example.com (placeholder)",
  lastUpdated: "2026-12-13",
  minimumAge: 18,
  retention:
    "Journey answers and feedback are kept for up to 24 months after your last interaction, then deleted or irreversibly anonymised. Contact details are deleted within 30 days of withdrawing all message consents. (Proposed policy — to be confirmed by GOAT; the current settings are shown on the privacy page.)",
  whatWeCollect: [
    "A random identifier stored on your device so you can come back to your routine. It is not linked to your name.",
    "The product you scanned, the QR code it came from, and when you scanned it.",
    "Your main hair concern and, if you choose, a second concern and your pin code.",
    "Your feedback on the product, if you choose to give it.",
    "Your email or WhatsApp number ONLY if you ask for a message and choose to share one.",
  ],
  whatWeDoNotDo: [
    "We do not ask for your name, date of birth, photos of your hair or scalp, or any medical history.",
    "We do not collect data from anyone under 18.",
    "We do not treat a QR scan as proof that you bought the product.",
    "We do not offer rewards in exchange for positive feedback.",
    "We do not share your data with the store you bought from, and we do not show your contact details to the teams who analyse feedback.",
  ],
};
