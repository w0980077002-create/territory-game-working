-- Season pass tiers: the client needs the number of server-recorded Arena wins and world boss hits in the season
-- (score_events) and the season id to key its one-time tier receipts. Same rights as before.
create or replace function public.vvr_assortment_state(p_player uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 with season as (select * from vvr.assortment_seasons where starts_at<=statement_timestamp()
   and ends_at>statement_timestamp() order by starts_at desc,id limit 1)
 select jsonb_build_object('open',vvr.assortment_open(p_player),
  'vipUntil',(select max(o.paid_at+interval '30 days') from vvr.stars_orders o join vvr.assortment_orders a on a.order_id=o.id
    where o.player_id=p_player and o.sku='edition-vip' and o.status='paid' and o.paid_at+interval '30 days'>statement_timestamp()),
  'season',(select jsonb_build_object('title',s.title,'endsAt',s.ends_at,
    'freeGoal',exists(select from vvr.score_events e where e.player_id=p_player and e.occurred_at>=s.starts_at and e.occurred_at<s.ends_at),
    'id',s.id,
    'participation',(select least(count(*),100) from vvr.score_events e where e.player_id=p_player and e.occurred_at>=s.starts_at and e.occurred_at<s.ends_at),
    'pass',exists(select from vvr.stars_orders o join vvr.assortment_orders a on a.order_id=o.id
      where a.season_id=s.id and o.player_id=p_player and o.sku='edition-pass' and o.status='paid')) from season s),
  'owned',coalesce((select jsonb_agg(distinct o.sku) from vvr.stars_orders o join vvr.assortment_orders a on a.order_id=o.id
   where o.player_id=p_player and o.status='paid' and o.sku in ('edition-north','edition-rome','edition-flag')),'[]'::jsonb),
  'adsOpen',vvr.network_allowed(p_player,'rewarded_ads'),
  'adTokens',(select count(*) from vvr.rewarded_impressions where player_id=p_player and completed_on is not null),
  'offers',(select jsonb_agg(jsonb_build_object('sku',sku,'title',title,'stars',stars) order by sort)
    from vvr.stars_offers where sku like 'edition-%'))
$$;
revoke all on function public.vvr_assortment_state(uuid) from public,anon,authenticated,service_role;
grant execute on function public.vvr_assortment_state(uuid) to service_role;
notify pgrst,'reload schema';
