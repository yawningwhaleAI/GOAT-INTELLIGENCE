-- Security model
-- 1. Browsers never talk to the database. Every read/write goes through server code
--    that checks the staff role (dashboard) or the customer's own anonymous cookie (journey).
-- 2. Defence in depth for Supabase: RLS is ON for every table and NO policies are granted
--    to the public 'anon' / 'authenticated' roles, so a leaked anon key reads nothing.
-- 3. Analytics code reads only the v_* views below, which never select contact details.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'products','product_content_history','qr_campaigns','customers','customer_contacts','qr_scans',
    'customer_profiles','routines','engagement_events','feedback','feedback_classifications',
    'consent_texts','consent_records','data_subject_requests','ai_insights','recommendations',
    'recommendation_history','experiments','experiment_metrics','staff_users','access_logs','app_meta']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on table %I from anon, authenticated', t);
  end loop;
end $$;

-- PII-free analytic views. security_invoker so RLS of the caller applies.
create or replace view v_customer_facts with (security_invoker = true) as
select
  c.id                         as customer_id,
  c.data_source,
  c.created_at,
  p.primary_concern,
  p.secondary_concern,
  p.hair_type,
  p.hair_texture,
  p.hair_treatments,
  p.wash_frequency,
  (p.customer_id is not null and p.primary_concern is not null) as has_profile,
  exists (select 1 from consent_records cr where cr.customer_id = c.id
          and cr.consent_type = 'follow_up_reminders' and cr.consent_status = 'granted'
          and cr.withdrawal_timestamp is null)                    as follow_up_opt_in,
  exists (select 1 from consent_records cr where cr.customer_id = c.id
          and cr.consent_type = 'marketing_tips' and cr.consent_status = 'granted'
          and cr.withdrawal_timestamp is null)                    as marketing_opt_in
from customers c
left join customer_profiles p on p.customer_id = c.id;

create or replace view v_scan_facts with (security_invoker = true) as
select s.id as scan_id, s.customer_id, s.product_id, s.campaign_id, s.scanned_at,
       q.channel as campaign_channel, s.purchase_channel, s.data_source
from qr_scans s
left join qr_campaigns q on q.id = s.campaign_id;

create or replace view v_feedback_facts with (security_invoker = true) as
select f.id as feedback_id, f.customer_id, f.product_id, f.scan_id, f.satisfaction_score,
       f.perceived_improvement, f.ease_of_use, f.usage_duration, f.liked_most, f.improvement_areas,
       f.positive_feedback, f.improvement_feedback, f.repurchase_intent, f.submitted_at, f.data_source,
       q.channel as campaign_channel, s.purchase_channel,
       fc.main_theme, fc.themes, fc.negative_themes, fc.sentiment, fc.category, fc.severity, fc.confidence, fc.classifier
from feedback f
left join qr_scans s on s.id = f.scan_id
left join qr_campaigns q on q.id = s.campaign_id
left join feedback_classifications fc on fc.feedback_id = f.id;
