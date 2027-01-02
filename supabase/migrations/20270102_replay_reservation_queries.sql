-- Register replay reservation queries. No table changes.
-- Apply before deploying the code that uses these queries.
insert into sipiteno_app.allowed_queries(source_query,target_query,param_count) values
('INSERT INTO public.billing_events (event_id) SELECT $1 WHERE NOT EXISTS (SELECT 1 FROM public.billing_events WHERE event_id IN ($2, $3)) ON CONFLICT (event_id) DO NOTHING RETURNING event_id','INSERT INTO sipiteno_app.billing_events (event_id) SELECT $1 WHERE NOT EXISTS (SELECT 1 FROM sipiteno_app.billing_events WHERE event_id IN ($2, $3)) ON CONFLICT (event_id) DO NOTHING RETURNING event_id',3),
('DELETE FROM public.billing_events WHERE event_id = $1 AND processed_at < now() - interval ''5 minutes'' AND NOT EXISTS (SELECT 1 FROM public.billing_events WHERE event_id IN ($2, $3)) RETURNING event_id','DELETE FROM sipiteno_app.billing_events WHERE event_id = $1 AND processed_at < now() - interval ''5 minutes'' AND NOT EXISTS (SELECT 1 FROM sipiteno_app.billing_events WHERE event_id IN ($2, $3)) RETURNING event_id',3)
on conflict (source_query) do nothing;
