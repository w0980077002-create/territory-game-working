-- World boss every day. Bosses were started by hand: the only one (30 000 HP) died to one player on 25.11 and none
-- followed. Now the first request after a day without a boss starts the next one for 24 hours, at most one a day.
-- HP follows the crowd: about 60% of the daily hits of the expected participants, so nobody kills it alone
-- (one player deals at most ~46 000 a day) and the goal grows with the game.
create function public.vvr_world_boss_ensure()
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
 v_now timestamptz:=clock_timestamp();
 last vvr.world_boss_events%rowtype;
 crowd integer;
 per_player bigint;
 cfg jsonb:=vvr.world_boss_config('{}'::jsonb);
 bosses constant text[][]:=array[
  ['minotaur_echo','Ётун Хримтурс'],['fire_abyss_lord','Владыка огненной бездны'],['spider_queen','Королева паутины'],
  ['fungal_king','Грибной король'],['capybara_bruiser','Капибара-Громила'],['senior_driller','Старший бурильщик'],
  ['moss_eater','Пожиратель мха']];
 k integer;
begin
 perform pg_advisory_xact_lock(hashtextextended('vvr.world_boss_ensure',0));
 perform 1 from vvr.world_boss_events where status='open' for update;
 perform vvr.world_boss_expire_if_due(id) from vvr.world_boss_events where status='open';
 if exists(select from vvr.world_boss_events where status='open') then return '{"status":"open"}'; end if;
 select * into last from vvr.world_boss_events order by starts_at desc limit 1;
 if found and last.starts_at>v_now-interval '24 hours' then return '{"status":"wait"}'; end if;
 -- Expected crowd: yesterday's fighters or today's active players, never fewer than 5.
 crowd:=greatest(5,
  coalesce((select count(distinct player_id) from vvr.world_boss_hits where event_id=last.id),0),
  coalesce((select count(distinct player_id) from vvr.analytics_events where at>v_now-interval '24 hours'),0));
 per_player:=floor((cfg->>'dailyHits')::numeric*((cfg->>'damageMin')::numeric+(cfg->>'damageMax')::numeric)/2*0.6);
 k:=1+(coalesce((select count(*) from vvr.world_boss_events),0)%array_length(bosses,1));
 insert into vvr.world_boss_events(title,boss,starts_at,ends_at,max_hp,hp,config,created_by)
  values(bosses[k][2],bosses[k][1],v_now,v_now+interval '24 hours',least(crowd*per_player,10000000000),
   least(crowd*per_player,10000000000),cfg,'auto');
 return jsonb_build_object('status','started','hp',least(crowd*per_player,10000000000),'crowd',crowd);
end;
$$;
revoke all on function public.vvr_world_boss_ensure() from public,anon,authenticated,service_role;
grant execute on function public.vvr_world_boss_ensure() to service_role;
notify pgrst,'reload schema';
