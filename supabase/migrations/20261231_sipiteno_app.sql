-- Move sipiteno.com persistence from Neon to the existing free Supabase project.
create schema if not exists sipiteno_app;
revoke all on schema sipiteno_app from public, anon, authenticated, service_role;
CREATE TABLE IF NOT EXISTS sipiteno_app.agent_pay_guard_preview_usage ( scope text NOT NULL, day date NOT NULL, ip_hash text NOT NULL, hits integer NOT NULL, PRIMARY KEY (scope, day, ip_hash) );
CREATE TABLE IF NOT EXISTS sipiteno_app.partner_attribution_events ( at timestamptz NOT NULL DEFAULT now(), referrer text, endpoint text NOT NULL, rail text, amount_usd numeric, tx_hash_or_key_id text, receipt_id text, payer_wallet text, marker text, payer_class text, network text, destination text );
ALTER TABLE sipiteno_app.partner_attribution_events ADD COLUMN IF NOT EXISTS payer_wallet text, ADD COLUMN IF NOT EXISTS marker text, ADD COLUMN IF NOT EXISTS payer_class text, ADD COLUMN IF NOT EXISTS network text, ADD COLUMN IF NOT EXISTS destination text;
CREATE INDEX IF NOT EXISTS partner_attribution_referrer_at_idx ON sipiteno_app.partner_attribution_events (referrer, at);
CREATE TABLE IF NOT EXISTS sipiteno_app.paid_receipt_log ( at timestamptz NOT NULL DEFAULT now(), receipt_id text NOT NULL, endpoint text NOT NULL, referrer text, rail text, amount_usd numeric, tx_hash text, kid text );
CREATE TABLE IF NOT EXISTS sipiteno_app.billing_api_keys ( key_hash text PRIMARY KEY, key_id text NOT NULL, plan text NOT NULL, quota_limit integer NOT NULL, quota_remaining integer NOT NULL, period_start timestamptz NOT NULL, period_end timestamptz NOT NULL, stripe_customer_id text, stripe_subscription_id text UNIQUE, status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), plan_type text, credits_remaining_millicents integer, stripe_session_id text );
ALTER TABLE sipiteno_app.billing_api_keys ADD COLUMN IF NOT EXISTS plan_type text;
ALTER TABLE sipiteno_app.billing_api_keys ADD COLUMN IF NOT EXISTS credits_remaining_millicents integer;
ALTER TABLE sipiteno_app.billing_api_keys ADD COLUMN IF NOT EXISTS stripe_session_id text;
ALTER TABLE sipiteno_app.billing_api_keys ADD COLUMN IF NOT EXISTS quota_window_start timestamptz;
CREATE INDEX IF NOT EXISTS billing_api_keys_sub_idx ON sipiteno_app.billing_api_keys (stripe_subscription_id);
CREATE UNIQUE INDEX IF NOT EXISTS billing_api_keys_session_uidx ON sipiteno_app.billing_api_keys (stripe_session_id) WHERE stripe_session_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS sipiteno_app.billing_key_claims ( session_id text PRIMARY KEY, api_key text NOT NULL, created_at timestamptz NOT NULL DEFAULT now() );
CREATE TABLE IF NOT EXISTS sipiteno_app.billing_audit ( id bigserial PRIMARY KEY, key_id text NOT NULL, route text NOT NULL, remaining integer, at timestamptz NOT NULL DEFAULT now() );
CREATE INDEX IF NOT EXISTS billing_audit_key_idx ON sipiteno_app.billing_audit (key_id, at DESC);
CREATE TABLE IF NOT EXISTS sipiteno_app.billing_events ( event_id text PRIMARY KEY, processed_at timestamptz NOT NULL DEFAULT now() );
CREATE TABLE IF NOT EXISTS sipiteno_app.call_log ( at timestamptz NOT NULL DEFAULT now(), route text NOT NULL, http_status integer NOT NULL DEFAULT 0, billed text, amount numeric, network text, tx_hash text, payer_hash text, marker text, payment_header_present boolean, payment_header_name text );
ALTER TABLE sipiteno_app.call_log ADD COLUMN IF NOT EXISTS marker text, ADD COLUMN IF NOT EXISTS payment_header_present boolean, ADD COLUMN IF NOT EXISTS payment_header_name text;
CREATE INDEX IF NOT EXISTS call_log_at_idx ON sipiteno_app.call_log (at);
CREATE INDEX IF NOT EXISTS call_log_route_idx ON sipiteno_app.call_log (route);
CREATE INDEX IF NOT EXISTS call_log_marker_at_idx ON sipiteno_app.call_log (marker, at) WHERE marker IS NOT NULL;
create table if not exists sipiteno_app.allowed_queries (source_query text primary key, target_query text not null, param_count integer not null);
create table if not exists sipiteno_app.migration_state (id text primary key, status text not null, details jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
alter table sipiteno_app.call_log enable row level security;
revoke all on sipiteno_app.call_log from public, anon, authenticated, service_role;
alter table sipiteno_app.partner_attribution_events enable row level security;
revoke all on sipiteno_app.partner_attribution_events from public, anon, authenticated, service_role;
alter table sipiteno_app.paid_receipt_log enable row level security;
revoke all on sipiteno_app.paid_receipt_log from public, anon, authenticated, service_role;
alter table sipiteno_app.billing_api_keys enable row level security;
revoke all on sipiteno_app.billing_api_keys from public, anon, authenticated, service_role;
alter table sipiteno_app.billing_key_claims enable row level security;
revoke all on sipiteno_app.billing_key_claims from public, anon, authenticated, service_role;
alter table sipiteno_app.billing_audit enable row level security;
revoke all on sipiteno_app.billing_audit from public, anon, authenticated, service_role;
alter table sipiteno_app.billing_events enable row level security;
revoke all on sipiteno_app.billing_events from public, anon, authenticated, service_role;
alter table sipiteno_app.agent_pay_guard_preview_usage enable row level security;
revoke all on sipiteno_app.agent_pay_guard_preview_usage from public, anon, authenticated, service_role;
alter table sipiteno_app.allowed_queries enable row level security;
revoke all on sipiteno_app.allowed_queries from public, anon, authenticated, service_role;
alter table sipiteno_app.migration_state enable row level security;
revoke all on sipiteno_app.migration_state from public, anon, authenticated, service_role;
revoke all on all sequences in schema sipiteno_app from public, anon, authenticated, service_role;
insert into sipiteno_app.allowed_queries(source_query,target_query,param_count) values
('DELETE FROM public.agent_pay_guard_preview_usage WHERE day < CURRENT_DATE - 3','DELETE FROM sipiteno_app.agent_pay_guard_preview_usage WHERE day < CURRENT_DATE - 3',0),
('INSERT INTO public.agent_pay_guard_preview_usage (scope, day, ip_hash, hits) VALUES ($1, $2::date, $3, 1) ON CONFLICT (scope, day, ip_hash) DO UPDATE SET hits = public.agent_pay_guard_preview_usage.hits + 1 WHERE public.agent_pay_guard_preview_usage.hits < $4 RETURNING hits','INSERT INTO sipiteno_app.agent_pay_guard_preview_usage (scope, day, ip_hash, hits) VALUES ($1, $2::date, $3, 1) ON CONFLICT (scope, day, ip_hash) DO UPDATE SET hits = sipiteno_app.agent_pay_guard_preview_usage.hits + 1 WHERE sipiteno_app.agent_pay_guard_preview_usage.hits < $4 RETURNING hits',4),
('INSERT INTO public.partner_attribution_events (referrer, endpoint, rail, amount_usd, tx_hash_or_key_id, receipt_id, payer_wallet, marker, payer_class, network, destination) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)','INSERT INTO sipiteno_app.partner_attribution_events (referrer, endpoint, rail, amount_usd, tx_hash_or_key_id, receipt_id, payer_wallet, marker, payer_class, network, destination) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)',11),
('INSERT INTO public.paid_receipt_log (receipt_id, endpoint, referrer, rail, amount_usd, tx_hash, kid) VALUES ($1, $2, $3, $4, $5, $6, $7)','INSERT INTO sipiteno_app.paid_receipt_log (receipt_id, endpoint, referrer, rail, amount_usd, tx_hash, kid) VALUES ($1, $2, $3, $4, $5, $6, $7)',7),
('SELECT referrer, amount_usd FROM public.partner_attribution_events WHERE referrer = $1 AND at >= $2 AND at < $3','SELECT referrer, amount_usd FROM sipiteno_app.partner_attribution_events WHERE referrer = $1 AND at >= $2 AND at < $3',3),
('SELECT * FROM public.billing_api_keys WHERE key_hash = $1 LIMIT 1','SELECT * FROM sipiteno_app.billing_api_keys WHERE key_hash = $1 LIMIT 1',1),
('SELECT * FROM public.billing_api_keys WHERE stripe_subscription_id = $1 LIMIT 1','SELECT * FROM sipiteno_app.billing_api_keys WHERE stripe_subscription_id = $1 LIMIT 1',1),
('SELECT * FROM public.billing_api_keys WHERE stripe_session_id = $1 LIMIT 1','SELECT * FROM sipiteno_app.billing_api_keys WHERE stripe_session_id = $1 LIMIT 1',1),
('INSERT INTO public.billing_api_keys ( key_hash, key_id, plan, quota_limit, quota_remaining, period_start, period_end, stripe_customer_id, stripe_subscription_id, status, plan_type, credits_remaining_millicents, stripe_session_id, quota_window_start ) VALUES ( $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14 ) ON CONFLICT (key_hash) DO UPDATE SET plan = EXCLUDED.plan, quota_limit = EXCLUDED.quota_limit, quota_remaining = EXCLUDED.quota_remaining, period_start = EXCLUDED.period_start, period_end = EXCLUDED.period_end, quota_window_start = COALESCE(EXCLUDED.quota_window_start, public.billing_api_keys.quota_window_start), stripe_customer_id = EXCLUDED.stripe_customer_id, stripe_subscription_id = EXCLUDED.stripe_subscription_id, status = EXCLUDED.status, plan_type = EXCLUDED.plan_type, credits_remaining_millicents = EXCLUDED.credits_remaining_millicents, stripe_session_id = COALESCE(EXCLUDED.stripe_session_id, public.billing_api_keys.stripe_session_id)','INSERT INTO sipiteno_app.billing_api_keys ( key_hash, key_id, plan, quota_limit, quota_remaining, period_start, period_end, stripe_customer_id, stripe_subscription_id, status, plan_type, credits_remaining_millicents, stripe_session_id, quota_window_start ) VALUES ( $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14 ) ON CONFLICT (key_hash) DO UPDATE SET plan = EXCLUDED.plan, quota_limit = EXCLUDED.quota_limit, quota_remaining = EXCLUDED.quota_remaining, period_start = EXCLUDED.period_start, period_end = EXCLUDED.period_end, quota_window_start = COALESCE(EXCLUDED.quota_window_start, sipiteno_app.billing_api_keys.quota_window_start), stripe_customer_id = EXCLUDED.stripe_customer_id, stripe_subscription_id = EXCLUDED.stripe_subscription_id, status = EXCLUDED.status, plan_type = EXCLUDED.plan_type, credits_remaining_millicents = EXCLUDED.credits_remaining_millicents, stripe_session_id = COALESCE(EXCLUDED.stripe_session_id, sipiteno_app.billing_api_keys.stripe_session_id)',14),
('UPDATE public.billing_api_keys SET plan = $1, quota_limit = $2, quota_remaining = $3, period_start = $4, period_end = $5, quota_window_start = $6, stripe_customer_id = COALESCE($7, stripe_customer_id), status = ''active'' WHERE stripe_subscription_id = $8 RETURNING *','UPDATE sipiteno_app.billing_api_keys SET plan = $1, quota_limit = $2, quota_remaining = $3, period_start = $4, period_end = $5, quota_window_start = $6, stripe_customer_id = COALESCE($7, stripe_customer_id), status = ''active'' WHERE stripe_subscription_id = $8 RETURNING *',8),
('UPDATE public.billing_api_keys SET quota_remaining = $1, quota_window_start = $2 WHERE key_hash = $3 AND status = ''active'' AND period_end > now() RETURNING *','UPDATE sipiteno_app.billing_api_keys SET quota_remaining = $1, quota_window_start = $2 WHERE key_hash = $3 AND status = ''active'' AND period_end > now() RETURNING *',3),
('UPDATE public.billing_api_keys SET status = ''revoked'', quota_remaining = 0 WHERE stripe_subscription_id = $1 RETURNING key_id','UPDATE sipiteno_app.billing_api_keys SET status = ''revoked'', quota_remaining = 0 WHERE stripe_subscription_id = $1 RETURNING key_id',1),
('UPDATE public.billing_api_keys SET quota_remaining = quota_remaining - 1 WHERE key_hash = $1 AND status = ''active'' AND quota_remaining > 0 AND period_end > now() RETURNING *','UPDATE sipiteno_app.billing_api_keys SET quota_remaining = quota_remaining - 1 WHERE key_hash = $1 AND status = ''active'' AND quota_remaining > 0 AND period_end > now() RETURNING *',1),
('UPDATE public.billing_api_keys SET credits_remaining_millicents = credits_remaining_millicents - $1 WHERE key_hash = $2 AND status = ''active'' AND plan_type = ''prepaid'' AND credits_remaining_millicents >= $3 AND period_end > now() RETURNING *','UPDATE sipiteno_app.billing_api_keys SET credits_remaining_millicents = credits_remaining_millicents - $1 WHERE key_hash = $2 AND status = ''active'' AND plan_type = ''prepaid'' AND credits_remaining_millicents >= $3 AND period_end > now() RETURNING *',3),
('INSERT INTO public.billing_key_claims (session_id, api_key) VALUES ($1, $2) ON CONFLICT (session_id) DO NOTHING','INSERT INTO sipiteno_app.billing_key_claims (session_id, api_key) VALUES ($1, $2) ON CONFLICT (session_id) DO NOTHING',2),
('DELETE FROM public.billing_key_claims WHERE session_id = $1 RETURNING api_key','DELETE FROM sipiteno_app.billing_key_claims WHERE session_id = $1 RETURNING api_key',1),
('SELECT api_key FROM public.billing_key_claims WHERE session_id = $1 LIMIT 1','SELECT api_key FROM sipiteno_app.billing_key_claims WHERE session_id = $1 LIMIT 1',1),
('INSERT INTO public.billing_audit (key_id, route, remaining) VALUES ($1, $2, $3)','INSERT INTO sipiteno_app.billing_audit (key_id, route, remaining) VALUES ($1, $2, $3)',3),
('SELECT route, remaining, at FROM public.billing_audit WHERE key_id = $1 ORDER BY at DESC LIMIT $2','SELECT route, remaining, at FROM sipiteno_app.billing_audit WHERE key_id = $1 ORDER BY at DESC LIMIT $2',2),
('INSERT INTO public.billing_events (event_id) VALUES ($1) ON CONFLICT (event_id) DO NOTHING RETURNING event_id','INSERT INTO sipiteno_app.billing_events (event_id) VALUES ($1) ON CONFLICT (event_id) DO NOTHING RETURNING event_id',1),
('DELETE FROM public.billing_events WHERE event_id = $1','DELETE FROM sipiteno_app.billing_events WHERE event_id = $1',1),
('INSERT INTO public.call_log (route, http_status, billed, amount, network, tx_hash, payer_hash, marker, payment_header_present, payment_header_name) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)','INSERT INTO sipiteno_app.call_log (route, http_status, billed, amount, network, tx_hash, payer_hash, marker, payment_header_present, payment_header_name) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)',10),
('SELECT 1 AS ok','SELECT 1 AS ok',0),
('DELETE FROM public.call_log WHERE at < now() - ($1 * interval ''1 day'') RETURNING route','DELETE FROM sipiteno_app.call_log WHERE at < now() - ($1 * interval ''1 day'') RETURNING route',1),
('SELECT COALESCE(network, ''unknown'') AS network, COALESCE(billed, ''unknown'') AS billed, COUNT(*) AS calls, SUM(CASE WHEN billed = ''paid'' THEN COALESCE(amount::numeric, 0) ELSE 0 END) AS usdc, COUNT(DISTINCT payer_hash) FILTER (WHERE billed = ''paid'') AS payers, MIN(at) AS first_at, MAX(at) AS last_at FROM public.call_log GROUP BY 1, 2 ORDER BY 3 DESC','SELECT COALESCE(network, ''unknown'') AS network, COALESCE(billed, ''unknown'') AS billed, COUNT(*) AS calls, SUM(CASE WHEN billed = ''paid'' THEN COALESCE(amount::numeric, 0) ELSE 0 END) AS usdc, COUNT(DISTINCT payer_hash) FILTER (WHERE billed = ''paid'') AS payers, MIN(at) AS first_at, MAX(at) AS last_at FROM sipiteno_app.call_log GROUP BY 1, 2 ORDER BY 3 DESC',0),
('SELECT route, COUNT(*) FILTER (WHERE billed = ''paid'') AS paid_calls, COALESCE(SUM(CASE WHEN billed = ''paid'' THEN COALESCE(amount::numeric, 0) ELSE 0 END), 0) AS usdc, COUNT(DISTINCT payer_hash) FILTER (WHERE billed = ''paid'') AS distinct_payers, MIN(at) FILTER (WHERE billed = ''paid'') AS first_paid_at, MAX(at) FILTER (WHERE billed = ''paid'') AS last_paid_at FROM public.call_log GROUP BY 1 HAVING COUNT(*) FILTER (WHERE billed = ''paid'') > 0 ORDER BY paid_calls DESC','SELECT route, COUNT(*) FILTER (WHERE billed = ''paid'') AS paid_calls, COALESCE(SUM(CASE WHEN billed = ''paid'' THEN COALESCE(amount::numeric, 0) ELSE 0 END), 0) AS usdc, COUNT(DISTINCT payer_hash) FILTER (WHERE billed = ''paid'') AS distinct_payers, MIN(at) FILTER (WHERE billed = ''paid'') AS first_paid_at, MAX(at) FILTER (WHERE billed = ''paid'') AS last_paid_at FROM sipiteno_app.call_log GROUP BY 1 HAVING COUNT(*) FILTER (WHERE billed = ''paid'') > 0 ORDER BY paid_calls DESC',0),
('SELECT at, route, amount::text AS amount, network, tx_hash, payer_hash FROM public.call_log WHERE billed = ''paid'' ORDER BY at ASC','SELECT at, route, amount::text AS amount, network, tx_hash, payer_hash FROM sipiteno_app.call_log WHERE billed = ''paid'' ORDER BY at ASC',0),
('SELECT COUNT(DISTINCT payer_hash) AS payers FROM public.call_log WHERE billed = ''paid''','SELECT COUNT(DISTINCT payer_hash) AS payers FROM sipiteno_app.call_log WHERE billed = ''paid''',0),
('SELECT COUNT(*) AS paid_calls, COALESCE(SUM(amount::numeric), 0) AS usdc FROM public.call_log WHERE billed = ''paid''','SELECT COUNT(*) AS paid_calls, COALESCE(SUM(amount::numeric), 0) AS usdc FROM sipiteno_app.call_log WHERE billed = ''paid''',0),
('SELECT payer_count FROM ( SELECT payer_hash, COUNT(*) AS payer_count FROM public.call_log WHERE billed = ''paid'' AND payer_hash IS NOT NULL GROUP BY payer_hash ) x WHERE payer_count > 1','SELECT payer_count FROM ( SELECT payer_hash, COUNT(*) AS payer_count FROM sipiteno_app.call_log WHERE billed = ''paid'' AND payer_hash IS NOT NULL GROUP BY payer_hash ) x WHERE payer_count > 1',0),
('SELECT route, count(*)::int AS calls, count(*) FILTER (WHERE billed = ''paid'' AND tx_hash IS NOT NULL)::int AS paid_settled, coalesce(sum(CASE WHEN billed = ''paid'' AND tx_hash IS NOT NULL AND amount IS NOT NULL THEN amount::float8 ELSE 0 END), 0)::float8 AS revenue FROM public.call_log WHERE at > now() - ($1 * interval ''1 day'') GROUP BY route','SELECT route, count(*)::int AS calls, count(*) FILTER (WHERE billed = ''paid'' AND tx_hash IS NOT NULL)::int AS paid_settled, coalesce(sum(CASE WHEN billed = ''paid'' AND tx_hash IS NOT NULL AND amount IS NOT NULL THEN amount::float8 ELSE 0 END), 0)::float8 AS revenue FROM sipiteno_app.call_log WHERE at > now() - ($1 * interval ''1 day'') GROUP BY route',1),
('SELECT DISTINCT route, payer_hash FROM public.call_log WHERE at > now() - ($1 * interval ''1 day'') AND billed = ''paid'' AND tx_hash IS NOT NULL AND payer_hash IS NOT NULL','SELECT DISTINCT route, payer_hash FROM sipiteno_app.call_log WHERE at > now() - ($1 * interval ''1 day'') AND billed = ''paid'' AND tx_hash IS NOT NULL AND payer_hash IS NOT NULL',1)
on conflict (source_query) do nothing;

create or replace function public.sos_sipiteno_pg(p_key text, p_query text, p_params jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
 q text;
 n integer;
 i integer := 1;
 ch text;
 num text;
 idx integer;
 v jsonb;
 literal text;
 built text := '';
 quoted boolean := false;
 result jsonb;
 cur refcursor;
 rec record;
 items jsonb[] := '{}';
begin
 if not coalesce(sos._key_ok(p_key),false) then
   raise exception 'forbidden' using errcode='42501';
 end if;
 select a.target_query, a.param_count into q,n
 from sipiteno_app.allowed_queries a where a.source_query=p_query;
 if not found then
   raise exception 'query_not_allowed' using errcode='42501';
 end if;
 if p_params is null or jsonb_typeof(p_params) <> 'array' or jsonb_array_length(p_params) <> n then
   raise exception 'invalid_parameters' using errcode='22023';
 end if;
 while i <= length(q) loop
   ch := substr(q,i,1);
   if ch = '''' then
     quoted := not quoted;
     built := built || ch;
     i := i+1;
   elsif not quoted and ch='$' and i<length(q) and substr(q,i+1,1) ~ '[0-9]' then
     num := '';
     i := i+1;
     while i <= length(q) and substr(q,i,1) ~ '[0-9]' loop
       num := num || substr(q,i,1);
       i := i+1;
     end loop;
     idx := num::integer;
     v := p_params -> (idx-1);
     if v is null or jsonb_typeof(v)='null' then literal := 'NULL';
     elsif jsonb_typeof(v) in ('string','number','boolean') then literal := quote_literal(v #>> '{}');
     else raise exception 'invalid_parameter_type' using errcode='22023';
     end if;
     built := built || literal;
   else
     built := built || ch;
     i := i+1;
   end if;
 end loop;
 perform set_config('standard_conforming_strings','on',true);
 if q ~* '^select' then
   open cur for execute built;
   loop
     fetch cur into rec;
     exit when not found;
     items := array_append(items, to_jsonb(rec));
   end loop;
   close cur;
   result := to_jsonb(items);
 elsif q ~* ' returning ' then
   execute 'with changed as (' || built || ') select coalesce(jsonb_agg(to_jsonb(changed)), ''[]''::jsonb) from changed' into result;
 else
   execute built;
   result := '[]'::jsonb;
 end if;
 return result;
end
$function$;

revoke all on function public.sos_sipiteno_pg(text,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.sos_sipiteno_pg(text,text,jsonb) to anon, authenticated, service_role;
notify pgrst, 'reload schema';
