-- 0003: align the product with the red-team review (Dec 2026).
--  1. Data minimisation: drop hair type/texture/treatments/wash frequency, free-text "other" concern and
--     self-reported purchase channel. Add an optional pin code (analytics see only the postal region) and an age gate.
--  2. Consent: separate, purpose-specific "marketing reminders" consent (routine tips + reorder reminders).
--  3. Reminder holdout: randomised 50/50 assignment of opted-in customers, configurable schedule,
--     message log with delivery, clicks and withdrawal. The holdout arm cannot receive a reorder reminder
--     (enforced by a foreign key on (assignment_id, arm) with arm fixed to 'reminder').
--  4. Measurement ladder: QR-tagged units shipped (exposure) and verified repeat-order reports (behaviour).
--  5. Insight structure: observed fact / pattern / hypothesis / recommended experiment + sample size and period.
--  6. Experiments: link to the source insight, measurement level, execution channel, readable-from date.
--  7. Retention policy configuration and a fuller data-subject-request workflow.

drop view if exists v_feedback_facts;
drop view if exists v_scan_facts;
drop view if exists v_customer_facts;

/* ---------- 1. data minimisation ---------- */
alter table customer_profiles drop column if exists primary_concern_other;
alter table customer_profiles drop column if exists hair_type;
alter table customer_profiles drop column if exists hair_texture;
alter table customer_profiles drop column if exists hair_treatments;
alter table customer_profiles drop column if exists wash_frequency;
alter table customer_profiles add column if not exists pin_code text check (pin_code ~ '^[1-9][0-9]{5}$');

alter table qr_scans drop column if exists purchase_channel;
alter table qr_scans drop column if exists purchase_channel_source;

alter table customers add column if not exists age_confirmed_at timestamptz;   -- "I am 18 or older"; no date of birth stored

-- The QR may link only to education and the same platform's listing (platform rule), never to D2C.
alter table qr_campaigns add column if not exists listing_url text;

/* ---------- 2. consent types ---------- */
-- follow_up_reminders = one feedback check-in (service message, no buy link).
-- marketing_reminders = routine tips + reorder reminders (marketing; subject to the holdout).
-- marketing_tips      = legacy type, kept only so historical records stay valid. Not offered any more.
alter table consent_texts drop constraint if exists consent_texts_consent_type_check;
alter table consent_texts add constraint consent_texts_consent_type_check
  check (consent_type in ('personalisation','follow_up_reminders','marketing_reminders','marketing_tips'));
alter table consent_records drop constraint if exists consent_records_consent_type_check;
alter table consent_records add constraint consent_records_consent_type_check
  check (consent_type in ('personalisation','follow_up_reminders','marketing_reminders','marketing_tips'));
alter table consent_records add column if not exists withdrawal_method text
  check (withdrawal_method in ('self_service','reminder_link','staff_on_request','superseded'));

/* ---------- 3. reminder holdout ---------- */
create table if not exists reminder_programmes (
  id                     text primary key,                 -- e.g. 'reorder-reminders'
  name                   text not null,
  status                 text not null default 'draft' check (status in ('draft','active','paused','ended')),
  reminder_arm_pct       integer not null default 50 check (reminder_arm_pct between 1 and 99),
  schedule_offsets_days  integer[] not null default '{28}', -- days after the scan; snapshotted per assignment
  started_on             date,
  ended_on               date,
  experiment_id          uuid references experiments(id) on delete set null,
  updated_by             text,
  updated_at             timestamptz not null default now(),
  check (array_length(schedule_offsets_days, 1) between 1 and 3)
);

create table if not exists reminder_assignments (
  id                     uuid primary key default gen_random_uuid(),
  programme_id           text not null references reminder_programmes(id),
  customer_id            uuid not null references customers(id) on delete cascade,
  scan_id                uuid references qr_scans(id) on delete set null,
  product_id             text references products(id),
  campaign_id            text references qr_campaigns(id),
  arm                    text not null check (arm in ('reminder','holdout')),
  bucket                 integer not null check (bucket between 0 and 99),
  assignment_method      text not null default 'fnv1a_bucket_v1',
  assigned_at            timestamptz not null default now(),
  schedule_offsets_days  integer[] not null,
  withdrawn_at           timestamptz,                      -- marketing consent withdrawn after assignment
  data_source            text not null default 'live' check (data_source in ('synthetic','demo_entry','live')),
  unique (programme_id, customer_id),
  unique (id, arm)
);
create index if not exists reminder_assignments_arm_idx on reminder_assignments(programme_id, arm);

create table if not exists reminder_messages (
  id              uuid primary key default gen_random_uuid(),
  kind            text not null check (kind in ('reorder_reminder','feedback_check_in')),
  customer_id     uuid not null references customers(id) on delete cascade,
  assignment_id   uuid,
  arm             text check (arm = 'reminder'),
  scan_id         uuid references qr_scans(id) on delete set null,
  sequence        integer not null default 1,
  due_at          timestamptz not null,
  status          text not null default 'scheduled'
                    check (status in ('scheduled','sent','delivered','failed','cancelled')),
  status_reason   text,                                     -- e.g. 'no messaging provider configured', 'consent withdrawn'
  channel         text check (channel in ('email','whatsapp')),
  provider        text,
  sent_at         timestamptz,
  delivered_at    timestamptz,
  link_token      text not null unique,                     -- tracked link + one-tap withdrawal
  first_clicked_at timestamptz,
  click_count     integer not null default 0,
  data_source     text not null default 'live' check (data_source in ('synthetic','demo_entry','live')),
  created_at      timestamptz not null default now(),
  -- A reorder reminder must belong to a REMINDER-arm assignment; the holdout arm cannot satisfy this key.
  foreign key (assignment_id, arm) references reminder_assignments(id, arm) on delete cascade,
  check ((kind = 'reorder_reminder') = (assignment_id is not null and arm is not null)),
  unique (assignment_id, sequence)
);
create index if not exists reminder_messages_due_idx on reminder_messages(status, due_at);
create index if not exists reminder_messages_customer_idx on reminder_messages(customer_id);

/* ---------- 4. measurement ladder ---------- */
create table if not exists qr_shipments (                    -- Level 0, exposure: QR-tagged units shipped
  id           uuid primary key default gen_random_uuid(),
  campaign_id  text not null references qr_campaigns(id),
  shipped_on   date not null,
  units        integer not null check (units > 0),
  source       text not null default 'warehouse_manual' check (source in ('warehouse_manual','warehouse_integration')),
  note         text,
  entered_by   text not null,
  data_source  text not null default 'live' check (data_source in ('synthetic','demo_entry','live')),
  entered_at   timestamptz not null default now()
);

create table if not exists attribution_codes (               -- one brand-funded code per test group, IF the platform allows it
  code          text primary key,
  platform      text not null check (platform in ('goat_website','zepkit','blipto','instakit')),
  programme_id  text references reminder_programmes(id),
  arm           text check (arm in ('reminder','holdout')),
  status        text not null default 'requested' check (status in ('requested','active','retired','not_supported')),
  note          text,
  created_by    text not null,
  created_at    timestamptz not null default now()
);

create table if not exists verified_order_reports (          -- Level 3, behaviour: only verified sources
  id                 uuid primary key default gen_random_uuid(),
  source             text not null check (source in ('platform_coupon_report','order_integration','d2c_order_system')),
  platform           text not null check (platform in ('goat_website','zepkit','blipto','instakit')),
  programme_id       text references reminder_programmes(id),
  arm                text check (arm in ('reminder','holdout')),
  code               text references attribution_codes(code),
  period_start       date not null,
  period_end         date not null,
  group_size         integer check (group_size > 0),        -- customers in the group, if known
  repeat_orders      integer not null check (repeat_orders >= 0),
  repeat_customers   integer check (repeat_customers >= 0),
  note               text,
  entered_by         text not null,
  entered_at         timestamptz not null default now(),
  data_source        text not null default 'live' check (data_source in ('synthetic','demo_entry','live')),
  check (period_end >= period_start)
);

/* ---------- 5. insight structure ---------- */
alter table ai_insights rename column implication to hypothesis;
alter table ai_insights rename column recommendation to next_action;
alter table ai_insights rename column experiment to recommended_experiment;
alter table ai_insights add column if not exists pattern text not null default '';
alter table ai_insights add column if not exists sample_size integer;
alter table ai_insights add column if not exists period_start date;
alter table ai_insights add column if not exists period_end date;
alter table ai_insights add column if not exists measurement_level text
  check (measurement_level in ('exposure','engagement','intent','behaviour','incrementality','feedback'));
alter table ai_insights add column if not exists language_check jsonb not null default '{}';

/* ---------- 6. experiments as the growth decision workflow ---------- */
alter table experiments add column if not exists source_insight_id uuid references ai_insights(id) on delete set null;
alter table experiments add column if not exists measurement_level text
  check (measurement_level in ('engagement','intent','behaviour','incrementality','feedback'));
alter table experiments add column if not exists execution text not null default 'in_product'
  check (execution in ('in_product','listing','search_ads','reminders','platform_assortment','other'));
alter table experiments add column if not exists readable_from date;   -- earliest date the primary KPI can be read
alter table recommendations add column if not exists experiment_id uuid references experiments(id) on delete set null;

/* ---------- 7. privacy operations ---------- */
create table if not exists retention_policies (
  data_category   text primary key check (data_category in
                    ('contact_details','free_text_feedback','journey_records','engagement_events','reminder_messages','access_logs')),
  retention_days  integer not null check (retention_days between 1 and 3650),
  measured_from   text not null check (measured_from in ('last_activity','consent_withdrawal','creation')),
  action          text not null check (action in ('delete','anonymise')),
  active          boolean not null default true,
  note            text,
  updated_by      text,
  updated_at      timestamptz not null default now()
);

alter table data_subject_requests drop constraint if exists data_subject_requests_status_check;
alter table data_subject_requests add constraint data_subject_requests_status_check
  check (status in ('received','verifying','in_progress','completed','rejected'));
alter table data_subject_requests add column if not exists channel text not null default 'self_service'
  check (channel in ('self_service','email','grievance_officer','other'));
alter table data_subject_requests add column if not exists due_by date;
alter table data_subject_requests add column if not exists erasure_summary jsonb;

/* ---------- RLS for new tables ---------- */
do $$
declare t text;
begin
  foreach t in array array['reminder_programmes','reminder_assignments','reminder_messages','qr_shipments',
                           'attribution_codes','verified_order_reports','retention_policies']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on table %I from anon, authenticated', t);
  end loop;
end $$;

/* ---------- PII-free views (recreated) ---------- */
create or replace view v_customer_facts with (security_invoker = true) as
select
  c.id                         as customer_id,
  c.data_source,
  c.created_at,
  p.primary_concern,
  p.secondary_concern,
  -- Only the postal region (first PIN digit) leaves this view; the pin code itself never does.
  case left(p.pin_code, 1)
    when '1' then 'north' when '2' then 'up_uttarakhand' when '3' then 'rajasthan_gujarat'
    when '4' then 'west_central' when '5' then 'south_ka_ap_ts' when '6' then 'south_tn_kl'
    when '7' then 'east_northeast' when '8' then 'bihar_jharkhand' when '9' then 'army_postal'
  end                          as postal_region,
  (p.customer_id is not null and p.primary_concern is not null) as has_profile,
  exists (select 1 from consent_records cr where cr.customer_id = c.id
          and cr.consent_type = 'follow_up_reminders' and cr.consent_status = 'granted'
          and cr.withdrawal_timestamp is null)                    as follow_up_opt_in,
  exists (select 1 from consent_records cr where cr.customer_id = c.id
          and cr.consent_type = 'marketing_reminders' and cr.consent_status = 'granted'
          and cr.withdrawal_timestamp is null)                    as marketing_opt_in,
  exists (select 1 from consent_records cr where cr.customer_id = c.id
          and cr.consent_type = 'marketing_reminders' and cr.consent_status = 'granted') as marketing_opt_in_ever
from customers c
left join customer_profiles p on p.customer_id = c.id;

create or replace view v_scan_facts with (security_invoker = true) as
select s.id as scan_id, s.customer_id, s.product_id, s.campaign_id, s.scanned_at,
       q.channel as campaign_channel, q.bundle, s.data_source
from qr_scans s
left join qr_campaigns q on q.id = s.campaign_id;

create or replace view v_feedback_facts with (security_invoker = true) as
select f.id as feedback_id, f.customer_id, f.product_id, f.scan_id, f.satisfaction_score,
       f.perceived_improvement, f.ease_of_use, f.usage_duration, f.liked_most, f.improvement_areas,
       f.positive_feedback, f.improvement_feedback, f.repurchase_intent, f.submitted_at, f.data_source,
       q.channel as campaign_channel,
       fc.main_theme, fc.themes, fc.negative_themes, fc.sentiment, fc.category, fc.severity, fc.confidence, fc.classifier
from feedback f
left join qr_scans s on s.id = f.scan_id
left join qr_campaigns q on q.id = s.campaign_id
left join feedback_classifications fc on fc.feedback_id = f.id;

-- Holdout facts: arm, timing and message outcomes per assignment. No contact details.
create or replace view v_reminder_facts with (security_invoker = true) as
select a.id as assignment_id, a.programme_id, a.customer_id, a.arm, a.assigned_at, a.withdrawn_at,
       a.product_id, q.channel as campaign_channel, a.data_source,
       count(m.id) filter (where m.kind = 'reorder_reminder')                                   as reminders_scheduled,
       count(m.id) filter (where m.kind = 'reorder_reminder' and m.status in ('sent','delivered')) as reminders_sent,
       count(m.id) filter (where m.kind = 'reorder_reminder' and m.status = 'delivered')         as reminders_delivered,
       count(m.id) filter (where m.kind = 'reorder_reminder' and m.status = 'cancelled')         as reminders_cancelled,
       min(m.first_clicked_at)                                                                  as first_click_at,
       coalesce(sum(m.click_count), 0)                                                          as clicks
from reminder_assignments a
left join qr_campaigns q on q.id = a.campaign_id
left join reminder_messages m on m.assignment_id = a.id
group by a.id, q.channel;
