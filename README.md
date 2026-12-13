# GOAT Repair Intelligence

Turns customer interactions with GOAT's on-pack QR codes into evidence-backed growth decisions.

Two surfaces share one backend and one database:

| Surface | Who | What |
|---|---|---|
| **QR journey** (`/q/{campaign}` → `/journey`) | Customers, on a phone, no login | 18+ check, plain notice, main concern, a personalised routine for the product in hand, optional feedback, and optional, separately consented check-in and reminder messages. Self-service data controls at `/my`. |
| **Intelligence dashboard** (`/dashboard`) | GOAT staff, signed in | Measurement ladder, reminder holdout, customers and concerns, satisfaction, feedback themes, AI insights, experiments, recommendations, a growth copilot, routine content and privacy operations. |

> **Demo data.** Out of the box the app runs on an embedded database seeded with **1,250 simulated customers**
> (labelled `DEMO DATA — SIMULATED CUSTOMER RECORDS` on every dashboard page). Entries you make through the
> journey are stored as `demo_entry`, separate from `synthetic`, and every chart can be filtered by data source.

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:3000. The landing page links to the demo QR codes and to staff sign-in.

| Demo account | Role | Can |
|---|---|---|
| `admin@goat.demo` | admin | everything, including programme settings, routine content and privacy operations |
| `analyst@goat.demo` | analyst | read everything, read comments, run AI, manage insights, experiments and recommendations |
| `viewer@goat.demo` | viewer | aggregates only (no verbatim comments, no changes) |

Password: `goat-demo` (or `DEMO_STAFF_PASSWORD`). Demo accounts exist only in the demo database.

Other commands:

```bash
npm test               # unit + integration tests (vitest, embedded database)
npm run typecheck
npm run lint
npm run build
npm run demo:inspect   # builds the demo database in memory and prints what the analytics find
```

## How it measures (the red-team alignment)

The product follows a **measurement ladder** and never skips a rung:

1. **Exposure** – QR-tagged units shipped (entered by GOAT from warehouse records).
2. **Engagement** – scans, completed profiles, consented opt-ins, routine engagement, feedback rate.
3. **Intent** – reminder link clicks. Reported from **Day 90** after the programme launch date.
4. **Behaviour** – verified repeat orders, **only** from per-arm coupon reports or an order integration. Read at **months 6–9**. Shown as *unavailable* until such data exists; never inferred from scans, clicks or stated intent.
5. **Incrementality** – the reminder arm vs a **randomised no-reminder holdout** (50/50 by default, deterministic hash per customer). Intention-to-treat, with sample-ratio checks and a power target (22% → 30% repeat needs ~471 per arm).
6. **Feedback** (alongside) – satisfaction, usage experience and *stated* repurchase intent: self-reported, never efficacy and never purchase.

Guarantees built into the schema and code:

* A reorder reminder can only exist for a **reminder-arm** assignment (composite foreign key; the holdout arm cannot satisfy it). Tested.
* Assignment happens only on an explicit marketing opt-in; withdrawal cancels pending reminders and keeps the assignment for intention-to-treat analysis.
* Scanners vs non-scanners is never presented as an effect (they are self-selected); the dashboard and copilot say so when asked.
* Each insight is split into **observed fact → pattern → hypothesis → recommended experiment**, with sample size, period, metrics, confidence, limitations and next action. Generated text passes a **numeric grounding check** (every number must come from the evidence) and a **claim-language check** (no efficacy or causal claims unless hedged).
* Any insight can be turned into a tracked **experiment** (hypothesis, segment, control/treatment, KPI, baseline, target, result, conclusion, next action). Behaviour and incrementality experiments cannot be completed before their *readable from* date.

Definitions of every metric are in the app at `/dashboard/definitions`.

## Privacy by design

What the journey collects: an anonymous device ID, the product and QR campaign scanned, the main hair concern, an optional second concern, an optional pin code, optional feedback, and consent records with timestamps and text versions. Contact details (email or WhatsApp number) only when a message consent is ticked, stored in a separate table and never in analytics. No photos, no medical history, no names.

* Age gate (18+); under-18s get general guidance and nothing is stored.
* Plain notice before anything is saved; a "no thanks" path stores nothing.
* Unbundled, unticked consents: feedback check-in and marketing reminders are separate.
* One-tap withdrawal from `/my` or from the link in every message (POST, so link previews cannot unsubscribe anyone).
* Self-service export (JSON) and deletion with a reference number; staff log email/grievance requests and execute them in Privacy operations.
* Configurable retention per data category with dry run, and an access log of logins, verbatim views, copilot questions, exports, erasures and settings changes.
* Staff roles enforced on every page and server action. Comments are masked for emails and phone numbers before display.
* With Postgres/Supabase: row-level security is enabled on every table with no grants to `anon`/`authenticated`; only the server role reads data. Analytics read PII-free views.

These controls support GOAT's obligations under the DPDP Act 2023 and DPDP Rules 2025; **they are not, by themselves, legal compliance.** The notice, consent texts and retention periods are placeholders for GOAT's counsel to review.

## AI

| Feature | With `ANTHROPIC_API_KEY` | Without (demo default) |
|---|---|---|
| Feedback classifier | Claude, structured output validated by a schema; falls back to rules on any error | Keyword rules (`rules-v1`), every label traceable to a keyword |
| Insight narratives | Claude writes pattern/hypothesis/experiment from computed findings; checked for grounding and claim language | Deterministic templates |
| Growth copilot | Claude with **read-only, aggregate-only tools** (no SQL, no raw records; comments only for roles allowed to read them); a self-hosted tool loop so customer data never leaves the server except as aggregates | Question routing to the same tools with fixed answer templates |

Statistics are always computed in code; the model only writes words around them. Model: `claude-opus-5-5`, with the server-side refusal fallback enabled (`fallbacks: "default"`).

## Simulated vs integrated

| Component | Status |
|---|---|
| Customer journey, consent, withdrawal, export, deletion | **Working** (embedded database; tested end to end in a browser) |
| Dashboard analytics, holdout readout, experiments, recommendations, content, privacy ops | **Working** on simulated data |
| Customer records | **Simulated** (1,250 synthetic customers, fixed seed) plus anything you enter (`demo_entry`) |
| Messaging provider (WhatsApp / email) | **Not connected.** Messages are scheduled and logged; the dispatcher records "not sent: no messaging provider configured". Nothing is ever marked sent without a provider. Synthetic records carry simulated delivery and clicks. |
| Coupon codes / order data (Behaviour, Incrementality) | **Not connected.** Staff can enter verified per-arm order reports by hand; otherwise the outcome stays unavailable. |
| QR-tagged shipments | Entered by staff (no warehouse integration) |
| Claude | Integrated in code; **not exercised against the live API in this build** (no key in the build environment). The rules engine is what was tested. |
| Postgres / Supabase | Driver and migrations written for it; **tested only on embedded PGlite.** Run the migrations against a staging database before use. |
| Staff authentication | Standalone (scrypt passwords, signed session cookie). Swap for SSO before production. |
| Legal review | **Pending.** Notice, consent texts, retention periods and grievance process need GOAT's counsel. |

## Deployment notes

1. **Database.** Create a Postgres database (Supabase works). Set `DATABASE_URL` (server-side connection string, never exposed to the browser). Migrations in `db/migrations` run automatically on first request; you can also apply them yourself in order.
2. **Secrets.** Set `SESSION_SECRET` (32+ random characters; sign-in refuses to work without it on a real database). Optionally `ANTHROPIC_API_KEY`. See `.env.example`.
3. **Staff accounts.** A live database has no demo users. Create real ones:
   ```bash
   STAFF_PASSWORD='a-long-unique-password' npm run staff:create -- someone@goat.example admin "Their Name"
   ```
4. **Mode.** Set `DATA_MODE=live` only when real customers will use it. Leave `SEED_SYNTHETIC` unset in production.
5. **Before real customers:** counsel signs off the notice, consent texts and retention; routine content is approved in *Routine content*; the programme launch date, reminder schedule and holdout split are set in *Measurement & holdout*; a messaging provider is integrated (`src/lib/reminders.ts → messagingProvider`).
6. **Host.** Any Node host for Next.js 16. On Vercel without `DATABASE_URL` the embedded database is in-memory and resets on every cold start (fine for a demo, not for data).

## Project map

```
db/migrations/        SQL schema, RLS and PII-free views (Postgres and PGlite)
src/app/q, journey/   customer QR journey; my/ privacy self-service; r/, u/ message links
src/app/dashboard/    staff dashboard (one folder per page, server actions alongside)
src/lib/analytics/    facts loader, filters, metrics, measurement ladder, statistics
src/lib/ai/           findings, narratives, grounding checks, classifier, copilot tools, Claude client
src/lib/reminders.ts  holdout assignment, consent withdrawal, dispatcher
src/lib/demo/         synthetic data generator and seed
tests/                vitest: statistics, checks, classifier, schema guarantees, measurement, consent, erasure
docs/                 PRD, schema, roadmap
```

More: [`docs/PRD.md`](docs/PRD.md) · [`docs/SCHEMA.md`](docs/SCHEMA.md) · [`docs/ROADMAP.md`](docs/ROADMAP.md)
