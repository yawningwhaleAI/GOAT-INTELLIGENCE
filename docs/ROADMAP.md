# Roadmap

**Now (built):** QR journey with consent/withdrawal/export/deletion; dashboard with measurement ladder and holdout; insights → experiments → recommendations; copilot; content and privacy admin; tests.

**Before real customers:** counsel review of notice, consent texts, retention and grievance process; approve routine content; set programme launch date; run migrations on staging Postgres/Supabase; create staff accounts; replace standalone auth with SSO; verify the Claude path with a real key.

**Days 0–90:** integrate a WhatsApp/email provider (`messagingProvider`); collect engagement and feedback; read the in-journey conditioner experiment.

**Day 90 – month 6:** report intent (reminder clicks); set up per-arm coupon codes with platforms or a D2C order feed.

**Months 6–9:** read verified repeat purchase and reminder incrementality from the holdout; decide whether to scale reminders.

**Later (explicitly out of MVP):** dark-store / quick-commerce demand intelligence, platform integrations beyond coupon reports.
