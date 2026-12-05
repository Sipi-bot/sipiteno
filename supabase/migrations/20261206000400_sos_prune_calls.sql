-- Delete sos.calls older than 90 days. Invoked from the daily health cron.
create or replace function public.sos_prune_calls(p_key text, p_days int default 90)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n int;
  days int;
begin
  if not sos._key_ok(p_key) then return jsonb_build_object('ok', false, 'reason', 'forbidden'); end if;
  days := case when p_days is null or p_days < 1 then 90 else least(p_days, 3650) end;
  delete from sos.calls where at < now() - make_interval(days => days);
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'deleted', n, 'older_than_days', days);
end $$;
revoke all on function public.sos_prune_calls(text, int) from public;
grant execute on function public.sos_prune_calls(text, int) to anon;
