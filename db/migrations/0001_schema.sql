-- GOAT Repair Intelligence: core schema
-- Portable PostgreSQL (tested on PGlite / Postgres 17). Runs unchanged on Supabase.
-- Principle: analytics never need PII. Contact details live in customer_contacts,
-- which no analytics view selects.

create table if not exists products (
  id                 text primary key,             -- slug, e.g. 'bond-repair-shampoo'
  name               text not null,
  category           text not null check (category in ('shampoo','conditioner','mask')),
  size_label         text not null,
  size_ml            integer not null check (size_ml > 0),
  mrp_inr            integer not null check (mrp_inr > 0),
  designed_for       text[] not null default '{}',  -- concern codes the product is positioned for
  description        text not null,
  content            jsonb not null,                -- approved usage instructions + education (editable)
  content_version    integer not null default 1,
  content_status     text not null default 'placeholder_pending_approval'
                       check (content_status in ('placeholder_pending_approval','approved')),
  content_updated_at timestamptz not null default now(),
  content_updated_by text,
  active             boolean not null default true
);

create table if not exists product_content_history (
  id          bigint generated always as identity primary key,
  product_id  text not null references products(id) on delete cascade,
  version     integer not null,
  content     jsonb not null,
  status      text not null,
  changed_by  text,
  changed_at  timestamptz not null default now(),
  unique (product_id, version)
);

-- A QR campaign = one printed QR code on one pack run. It identifies the product
-- and the stock's intended channel. It does NOT prove a purchase.
create table if not exists qr_campaigns (
  id           text primary key,                   -- e.g. 'zep-brs'
  product_id   text not null references products(id),
  channel      text not null check (channel in ('goat_website','zepkit','blipto','instakit','other')),
  label        text not null,
  bundle       text check (bundle in ('repair_duo')),   -- pack sold inside a bundle
  started_on   date not null,
  active       boolean not null default true
);

create table if not exists customers (
  id            uuid primary key default gen_random_uuid(),
  anonymous_id  text not null unique,              -- random device token; not derived from identity
  data_source   text not null default 'live' check (data_source in ('synthetic','demo_entry','live')),
  created_at    timestamptz not null default now()
);

-- PII, only when the customer opts into follow-ups AND chooses to share a contact.
create table if not exists customer_contacts (
  customer_id       uuid primary key references customers(id) on delete cascade,
  email             text,
  phone             text,
  preferred_channel text check (preferred_channel in ('email','whatsapp')),
  created_at        timestamptz not null default now(),
  check (email is not null or phone is not null)
);

create table if not exists qr_scans (
  id                       uuid primary key default gen_random_uuid(),
  customer_id              uuid not null references customers(id) on delete cascade,
  product_id               text not null references products(id),
  campaign_id              text references qr_campaigns(id),
  scanned_at               timestamptz not null default now(),
  purchase_channel         text check (purchase_channel in
                             ('goat_website','zepkit','blipto','instakit','other_online','offline_store','gift','prefer_not_say')),
  purchase_channel_source  text check (purchase_channel_source in ('self_reported','not_provided')),
  data_source              text not null default 'live' check (data_source in ('synthetic','demo_entry','live'))
);
create index if not exists qr_scans_customer_idx on qr_scans(customer_id);
create index if not exists qr_scans_product_time_idx on qr_scans(product_id, scanned_at);

create table if not exists customer_profiles (
  customer_id             uuid primary key references customers(id) on delete cascade,
  primary_concern         text check (primary_concern in
                            ('hair_damage','dry_frizzy','hair_fall','dandruff','lack_of_shine','weak_brittle','other')),
  primary_concern_other   text check (char_length(primary_concern_other) <= 120),
  secondary_concern       text check (secondary_concern in
                            ('hair_damage','dry_frizzy','hair_fall','dandruff','lack_of_shine','weak_brittle','other')),
  hair_type               text check (hair_type in ('straight','wavy','curly','coily')),
  hair_texture            text check (hair_texture in ('fine','medium','thick')),
  hair_treatments         text[] not null default '{}',   -- subset of chemically_treated, coloured, heat_styled, untreated
  wash_frequency          text check (wash_frequency in ('daily','every_2_3_days','twice_weekly','weekly_or_less')),
  updated_at              timestamptz not null default now(),
  check (secondary_concern is null or secondary_concern <> primary_concern)
);

create table if not exists routines (
  id               uuid primary key default gen_random_uuid(),
  customer_id      uuid not null references customers(id) on delete cascade,
  product_id       text not null references products(id),
  scan_id          uuid references qr_scans(id) on delete set null,
  routine_content  jsonb not null,                 -- snapshot of exactly what was shown
  content_version  integer not null,
  experiment_id    uuid,
  variant          text check (variant in ('control','test')),
  created_at       timestamptz not null default now()
);
create index if not exists routines_customer_idx on routines(customer_id);

create table if not exists engagement_events (
  id             bigint generated always as identity primary key,
  customer_id    uuid not null references customers(id) on delete cascade,
  scan_id        uuid references qr_scans(id) on delete set null,
  event_type     text not null check (event_type in (
                   'journey_started','profile_completed','product_confirmed','routine_viewed',
                   'routine_step_expanded','conditioner_info_viewed','education_viewed',
                   'product_link_clicked','experiment_exposure','feedback_started','feedback_submitted')),
  event_props    jsonb not null default '{}',
  experiment_id  uuid,
  variant        text check (variant in ('control','test')),
  occurred_at    timestamptz not null default now()
);
create index if not exists events_customer_idx on engagement_events(customer_id);
create index if not exists events_type_time_idx on engagement_events(event_type, occurred_at);
create index if not exists events_experiment_idx on engagement_events(experiment_id) where experiment_id is not null;

create table if not exists feedback (
  id                     uuid primary key default gen_random_uuid(),
  customer_id            uuid not null references customers(id) on delete cascade,
  product_id             text not null references products(id),
  scan_id                uuid references qr_scans(id) on delete set null,
  satisfaction_score     smallint check (satisfaction_score between 1 and 5),
  perceived_improvement  text check (perceived_improvement in ('noticeable','slight','none_yet','worse','too_early')),
  ease_of_use            text check (ease_of_use in ('very_easy','easy','okay','difficult')),
  usage_duration         text check (usage_duration in ('under_1_week','1_2_weeks','3_4_weeks','over_4_weeks')),
  liked_most             text[] not null default '{}',
  improvement_areas      text[] not null default '{}',
  positive_feedback      text check (char_length(positive_feedback) <= 1000),
  improvement_feedback   text check (char_length(improvement_feedback) <= 1000),
  repurchase_intent      text check (repurchase_intent in ('definitely','probably','not_sure','probably_not','definitely_not')),
  submitted_at           timestamptz not null default now(),
  data_source            text not null default 'live' check (data_source in ('synthetic','demo_entry','live'))
);
create index if not exists feedback_product_time_idx on feedback(product_id, submitted_at);
create index if not exists feedback_customer_idx on feedback(customer_id);

-- AI / rules classification of the free text. One row per feedback, latest classifier wins.
create table if not exists feedback_classifications (
  feedback_id        uuid primary key references feedback(id) on delete cascade,
  main_theme         text not null,
  themes             text[] not null default '{}',   -- every theme mentioned
  negative_themes    text[] not null default '{}',   -- themes raised as a problem
  sentiment          text not null check (sentiment in ('positive','neutral','negative','mixed')),
  product_mentioned  text,
  concern_mentioned  text,
  category           text not null,
  severity           text not null check (severity in ('low','medium','high')),
  confidence         numeric(4,3) not null check (confidence between 0 and 1),
  classifier         text not null,                 -- 'rules-v1' or 'claude:<model>'
  classified_at      timestamptz not null default now()
);
create index if not exists fc_theme_idx on feedback_classifications(main_theme);

-- Consent: append-only. A withdrawal sets withdrawn_at on the active record.
create table if not exists consent_texts (
  version       text primary key,                  -- e.g. 'follow_up_reminders@2026-07-01'
  consent_type  text not null check (consent_type in ('personalisation','follow_up_reminders','marketing_tips')),
  body          text not null,
  effective_from date not null
);

create table if not exists consent_records (
  id                    uuid primary key default gen_random_uuid(),
  customer_id           uuid not null references customers(id) on delete cascade,
  consent_type          text not null check (consent_type in ('personalisation','follow_up_reminders','marketing_tips')),
  consent_status        text not null check (consent_status in ('granted','declined')),
  consent_text_version  text not null references consent_texts(version),
  consent_timestamp     timestamptz not null default now(),
  withdrawal_timestamp  timestamptz,
  data_source           text not null default 'live' check (data_source in ('synthetic','demo_entry','live'))
);
create index if not exists consent_customer_idx on consent_records(customer_id, consent_type);

create table if not exists data_subject_requests (
  id            uuid primary key default gen_random_uuid(),
  customer_ref  text not null,                     -- anonymous_id; survives deletion of the customer row
  request_type  text not null check (request_type in ('deletion','access')),
  status        text not null default 'received' check (status in ('received','completed','rejected')),
  note          text,
  requested_at  timestamptz not null default now(),
  completed_at  timestamptz,
  handled_by    text
);

create table if not exists ai_insights (
  id                 uuid primary key default gen_random_uuid(),
  finding_key        text not null,                -- stable id of the statistical finding it explains
  title              text not null,
  observation        text not null,                -- rendered by the server from evidence, never by the model
  evidence           jsonb not null,               -- the exact numbers behind the observation
  implication        text not null,
  recommendation     text not null,
  experiment         text not null,
  success_metrics    text[] not null default '{}',
  confidence         text not null check (confidence in ('high','medium','low','preliminary')),
  limitations        text not null,
  grounding          jsonb not null default '{}',  -- numeric grounding check result
  generator          text not null,                -- 'rules-v1' or 'claude:<model>'
  status             text not null default 'new' check (status in ('new','reviewed','dismissed','converted')),
  run_id             uuid not null,
  generated_at       timestamptz not null default now()
);
create index if not exists ai_insights_run_idx on ai_insights(run_id);

create table if not exists recommendations (
  id                 uuid primary key default gen_random_uuid(),
  title              text not null,
  description        text not null,
  area               text not null check (area in ('product_education','listing_content','creative','product_development','packaging','cx','pricing')),
  priority           text not null default 'medium' check (priority in ('high','medium','low')),
  status             text not null default 'new' check (status in ('new','under_review','approved','in_progress','completed','rejected')),
  source_insight_id  uuid references ai_insights(id) on delete set null,
  evidence_summary   text,
  owner              text,
  created_by         text not null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table if not exists recommendation_history (
  id                 bigint generated always as identity primary key,
  recommendation_id  uuid not null references recommendations(id) on delete cascade,
  from_status        text,
  to_status          text not null,
  note               text,
  changed_by         text not null,
  changed_at         timestamptz not null default now()
);

create table if not exists experiments (
  id                  uuid primary key default gen_random_uuid(),
  experiment_name     text not null,
  hypothesis          text not null,
  target_segment      text not null,
  product_id          text references products(id),
  control_experience  text not null,
  test_experience     text not null,
  start_date          date,
  end_date            date,
  primary_kpi         text not null,
  secondary_kpis      text[] not null default '{}',
  baseline            text,
  target              text,
  actual_result       text,
  status              text not null default 'draft' check (status in ('draft','running','completed','stopped')),
  conclusion          text,
  next_action         text,
  surface             text check (surface in ('routine_conditioner_education')),  -- in-product surface this app can randomise
  allocation_pct      integer not null default 50 check (allocation_pct between 0 and 100),
  created_by          text not null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);
-- Only one running experiment per in-product surface, so assignment is unambiguous.
create unique index if not exists one_running_per_surface
  on experiments(surface) where status = 'running' and surface is not null;

create table if not exists experiment_metrics (
  id                  uuid primary key default gen_random_uuid(),
  experiment_id       uuid not null references experiments(id) on delete cascade,
  metric_name         text not null,
  control_value       numeric,
  test_value          numeric,
  control_n           integer,
  test_n              integer,
  measurement_period  text not null,
  source              text not null check (source in ('manual_external','in_product_snapshot')),
  note                text,
  recorded_by         text not null,
  recorded_at         timestamptz not null default now()
);

create table if not exists staff_users (
  id             uuid primary key default gen_random_uuid(),
  email          text not null unique,
  display_name   text not null,
  role           text not null check (role in ('admin','analyst','viewer')),
  password_hash  text not null,                    -- scrypt; used only in standalone auth mode
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);

create table if not exists access_logs (
  id           bigint generated always as identity primary key,
  actor        text not null,
  actor_role   text not null,
  action       text not null,
  resource     text not null,
  detail       jsonb not null default '{}',
  occurred_at  timestamptz not null default now()
);
create index if not exists access_logs_time_idx on access_logs(occurred_at desc);

create table if not exists app_meta (
  key    text primary key,
  value  jsonb not null
);
