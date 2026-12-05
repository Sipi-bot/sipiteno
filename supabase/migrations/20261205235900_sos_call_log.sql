-- Call log + weekly stats + health ping (Sipiteno free Supabase project).
-- Minimised columns: no IP, no user-agent, no bodies. payer_hash is HMAC-only (same key as sos.events).
create table if not exists sos.calls (
  id bigserial primary key,
  at timestamptz not null default now(),
  route text not null,
  http_status int not null,
  billed text not null,
  amount text,
  network text,
  tx_hash text,
  payer_hash text
);
create index if not exists calls_at on sos.calls (at);
create index if not exists calls_route_at on sos.calls (route, at);
alter table sos.calls enable row level security;
revoke all on sos.calls from public, anon, authenticated;

create or replace function public.sos_log_call(
  p_key text, p_route text, p_http_status int, p_billed text,
  p_amount text, p_network text, p_tx_hash text, p_payer_hash text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not sos._key_ok(p_key) then return jsonb_build_object('ok', false, 'reason', 'forbidden'); end if;
  insert into sos.calls (route, http_status, billed, amount, network, tx_hash, payer_hash)
  values (
    left(coalesce(p_route, ''), 200),
    least(greatest(coalesce(p_http_status, 0), 0), 599),
    left(coalesce(p_billed, 'error'), 16),
    left(p_amount, 32),
    left(p_network, 32),
    left(p_tx_hash, 80),
    left(p_payer_hash, 64)
  );
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.sos_ping(p_key text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not sos._key_ok(p_key) then return jsonb_build_object('ok', false, 'reason', 'forbidden'); end if;
  insert into sos.calls (route, http_status, billed) values ('supabase', 200, 'health');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.sos_weekly_stats(p_key text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  wend timestamptz;
  wstart timestamptz;
  rec record;
begin
  if not sos._key_ok(p_key) then return jsonb_build_object('ok', false, 'reason', 'forbidden'); end if;
  -- Friday 17:00 Europe/Athens scoreboard window (same as weekly-metrics.sql).
  wend := (date_trunc('week', now() at time zone 'Europe/Athens') + interval '4 days 17 hours') at time zone 'Europe/Athens';
  if now() < wend then wend := wend - interval '7 days'; end if;
  wstart := wend - interval '7 days';
  select
    count(*) filter (where billed is distinct from 'health') as calls,
    count(*) filter (where billed = 'free' and http_status = 200) as free_ok,
    count(*) filter (where billed = 'free') as free_attempts,
    count(*) filter (where billed = 'paid' and tx_hash is not null) as paid_settled,
    count(*) filter (where billed = 'paid' and tx_hash is null) as paid_not_charged,
    count(*) filter (where billed = 'paid') as paid_attempts,
    count(*) filter (where billed = 'unpaid') as unpaid,
    count(*) filter (where billed = 'health') as health_probes,
    coalesce(sum(amount::numeric) filter (where billed = 'paid' and tx_hash is not null and amount ~ '^[0-9]+(\.[0-9]+)?$'), 0) as revenue_usdc,
    count(distinct payer_hash) filter (where billed = 'free' and payer_hash is not null) as free_wallets,
    count(distinct payer_hash) filter (where billed = 'paid' and tx_hash is not null and payer_hash is not null) as paying_wallets,
    count(distinct payer_hash) filter (
      where billed = 'paid' and tx_hash is not null and payer_hash is not null
        and payer_hash in (select c2.payer_hash from sos.calls c2 where c2.at >= wstart and c2.at < wend and c2.billed = 'free' and c2.payer_hash is not null)
    ) as free_to_paid_wallets
  into rec
  from sos.calls
  where at >= wstart and at < wend;
  return jsonb_build_object(
    'ok', true,
    'window_start', wstart,
    'window_end', wend,
    'calls', rec.calls,
    'free_ok', rec.free_ok,
    'free_attempts', rec.free_attempts,
    'paid_settled', rec.paid_settled,
    'paid_not_charged', rec.paid_not_charged,
    'paid_attempts', rec.paid_attempts,
    'unpaid', rec.unpaid,
    'health_probes', rec.health_probes,
    'revenue_usdc', rec.revenue_usdc,
    'refund_share', case when rec.paid_attempts > 0 then round(100.0 * rec.paid_not_charged / rec.paid_attempts, 1) else null end,
    'free_wallets', rec.free_wallets,
    'paying_wallets', rec.paying_wallets,
    'free_to_paid_wallets', rec.free_to_paid_wallets,
    'free_to_paid_rate', case when rec.free_wallets > 0 then round(100.0 * rec.free_to_paid_wallets / rec.free_wallets, 1) else null end
  );
end $$;

revoke all on function public.sos_log_call(text, text, int, text, text, text, text, text) from public;
revoke all on function public.sos_ping(text) from public;
revoke all on function public.sos_weekly_stats(text) from public;
grant execute on function public.sos_log_call(text, text, int, text, text, text, text, text) to anon;
grant execute on function public.sos_ping(text) to anon;
grant execute on function public.sos_weekly_stats(text) to anon;
