# Schema

Migrations: `db/migrations/0001_schema.sql`, `0002_security_and_views.sql`, `0003_redteam_alignment.sql` (run in order, automatically on first request). RLS is enabled on every table with no grants to `anon`/`authenticated`.

| Area | Tables |
|---|---|
| Catalogue | `products` (routine content + version/status), `product_content_history`, `qr_campaigns`, `qr_shipments` |
| Customer (anonymous) | `customers` (anonymous_id, data_source, age_confirmed_at), `customer_profiles` (concerns, optional pin), `qr_scans`, `routines` (snapshot + content_version), `engagement_events`, `feedback`, `feedback_classifications` |
| Contact (PII, separate) | `customer_contacts` — only with an active message consent; never read by analytics |
| Consent & privacy | `consent_texts` (versioned), `consent_records` (grant/decline/withdrawal + method), `data_subject_requests`, `retention_policies`, `access_logs` |
| Reminder holdout | `reminder_programmes` (arm %, schedule), `reminder_assignments` (arm, bucket, method, withdrawn_at; unique (id, arm)), `reminder_messages` (FK (assignment_id, arm) → reminder arm only), `attribution_codes`, `verified_order_reports` |
| Decisions | `ai_insights` (fact/pattern/hypothesis/experiment, n, period, level, grounding, language_check), `experiments`, `experiment_metrics`, `recommendations`, `recommendation_history` |
| System | `staff_users`, `app_meta`, `schema_migrations` |

PII-free analytics views (`security_invoker`): `v_customer_facts`, `v_scan_facts`, `v_feedback_facts`, `v_reminder_facts`.

Key invariants (tested in `tests/db.test.ts`): no reorder reminder can reference a holdout assignment; assignments exist only for marketing opt-ins; views expose no contact columns; erasure cascades from `customers`.
