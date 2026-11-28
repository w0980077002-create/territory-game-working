-- Rewarded ads, Monetag postback: the client learns which views were confirmed by the provider's server.
-- Rewards are applied once per attempt on the client (receipt `ad:<attempt>`); the server limits 3 per UTC day.
create function public.vvr_rewarded_ad_receipts(p_player uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(jsonb_build_object('attempt',id,'day',completed_on,'n',n) order by completed_on,n),'[]'::jsonb) from (
  select id,completed_on,row_number() over (partition by completed_on order by created_at,id) n
  from vvr.rewarded_impressions where player_id=p_player and completed_on is not null
   and completed_on>=(clock_timestamp() at time zone 'UTC')::date-6) r
$$;
revoke all on function public.vvr_rewarded_ad_receipts(uuid) from public,anon,authenticated,service_role;
grant execute on function public.vvr_rewarded_ad_receipts(uuid) to service_role;
notify pgrst,'reload schema';
