-- FOUNDERS 1000: the first 1000 confirmed real players (server-confirmed Telegram account + first server-confirmed
-- completed PvE battle) get the cosmetic title. Computed from kept records only; admins and test accounts never count.
begin;
set local plpgsql.check_asserts=on;
do $$
declare
 base timestamptz:='2026-12-01 10:00:00+00';
 early uuid:=vvr.resolve_player('77001','Ранний');
 hunter uuid:=vvr.resolve_player('77002','Boss hunter');
 both_ways uuid:=vvr.resolve_player('77003','Both');
 idle uuid:=vvr.resolve_player('77004','Без боя');
 open_only uuid:=vvr.resolve_player('77005','Open event');
 unverified uuid:=vvr.resolve_player('77006','Not verified');
 admin uuid:=vvr.resolve_player('77007','Admin');
 tester uuid:=vvr.resolve_player('77008','Tester');
 done_event uuid; open_event uuid; r jsonb; old_state jsonb; wallets_before jsonb; i int; p uuid;
 founders_before jsonb; place_1000 uuid; place_1001 uuid; place_999 uuid;
begin
 -- Start from a clean count: players made by earlier scenarios on this scratch cluster are set aside as test ones.
 insert into vvr.test_players(player_id,marked_by)
  select id,'qa' from vvr.players where id not in (early,hunter,both_ways,idle,open_only,unverified,admin,tester)
  on conflict do nothing;
 delete from vvr.admin_access where role<>'owner' or player_id<>admin;
 delete from vvr.admin_credentials where player_id not in (select player_id from vvr.admin_access);
 delete from vvr.admin_access where role='owner';
 insert into vvr.admin_access(player_id,role) values(admin,'owner');
 insert into vvr.test_players(player_id,marked_by) values(tester,'qa');
 wallets_before:=(select coalesce(jsonb_agg(to_jsonb(w) order by w.player_id,w.resource),'[]') from vvr.wallets w);

 -- Server only; nothing reachable from the browser.
 assert not has_function_privilege('anon','vvr.founders_1000_order()','EXECUTE');
 assert not has_function_privilege('authenticated','vvr.founders_1000_order()','EXECUTE');
 assert not has_function_privilege('service_role','vvr.founders_1000_order()','EXECUTE');
 assert not has_function_privilege('service_role','vvr.founders_1000_state(uuid)','EXECUTE');
 assert not has_function_privilege('anon','public.vvr_founders_state(uuid)','EXECUTE');
 assert has_function_privilege('service_role','public.vvr_founders_state(uuid)','EXECUTE');
 assert (select provolatile='s' from pg_proc where oid='vvr.founders_1000_order()'::regprocedure),'reads only';
 assert not has_function_privilege('service_role','vvr.founders_1000_grant()','EXECUTE');
 assert not has_table_privilege('service_role','vvr.founders_1000_titles','SELECT');
 assert not has_table_privilege('authenticated','vvr.founders_1000_titles','INSERT');
 assert (select relrowsecurity and relforcerowsecurity from pg_class where oid='vvr.founders_1000_titles'::regclass);

 -- Qualifying battles: the campaign's first boss confirmed by the server; a finished world boss event with a hit.
 insert into vvr.campaign_boss_attempts(player_id,client_attempt,hero,seed,started_at,checked_at,verified_at) values
  (early,gen_random_uuid(),'berserker',1,base,base,base+interval '1 minute'),
  (both_ways,gen_random_uuid(),'ranger',2,base,base,base+interval '5 minutes'),
  (unverified,gen_random_uuid(),'runologist',3,base,base,null),
  (admin,gen_random_uuid(),'ranger',4,base-interval '1 day',base,base-interval '1 day'),
  (tester,gen_random_uuid(),'ranger',5,base-interval '1 day',base,base-interval '1 day');
 insert into vvr.world_boss_events(title,boss,starts_at,ends_at,max_hp,hp,status,config,finished_at)
  values('Finished','fenrir',base,base+interval '1 day',1000,400,'expired','{}',base+interval '3 minutes') returning id into done_event;
 -- Only one world boss runs at a time: an earlier scenario's event is closed (its players are set aside above).
 update vvr.world_boss_events set status='expired',finished_at=clock_timestamp() where status='open';
 insert into vvr.world_boss_events(title,boss,starts_at,ends_at,max_hp,hp,status,config)
  values('Open','fenrir',base,base+interval '10 days',1000,900,'open','{}') returning id into open_event;
 insert into vvr.world_boss_participants(event_id,player_id,display_name,total_damage,total_hits) values
  (done_event,hunter,'Boss hunter',10,1),(done_event,both_ways,'Both',10,1),(done_event,idle,'Без боя',0,0),
  (done_event,admin,'Admin',10,1),(open_event,open_only,'Open event',10,1);
 insert into vvr.world_boss_hits(event_id,player_id,request_id,damage,critical,killing,hit_at) values
  (done_event,hunter,gen_random_uuid(),5,false,false,base+interval '2 minutes'),
  (done_event,hunter,gen_random_uuid(),5,false,true,base+interval '2 minutes 30 seconds'),
  (done_event,both_ways,gen_random_uuid(),10,false,false,base),
  (done_event,admin,gen_random_uuid(),10,false,false,base),
  (open_event,open_only,gen_random_uuid(),10,false,false,base);

 -- Closed campaign: the reply is exactly the old one, nothing promised.
 old_state:=public.vvr_founders_state(early);
 assert old_state='{"visible":false}'::jsonb,old_state::text;
 assert public.vvr_login_profile(early,null,null)='{"visible":false}'::jsonb;
 assert not exists(select from vvr.founders_1000_titles),'nothing granted while closed';

 update vvr.network_features set enabled=true where name='founders_1000';
 -- Order: early (campaign 10:01), hunter and both_ways (event ended 10:03; both_ways' own campaign proof is later),
 -- each counted once. Not counted: no battle, an event still running, an unfinished proof, the admin, the tester.
 assert (select jsonb_agg(player_id order by place) from vvr.founders_1000_order())
  =jsonb_build_array(early,least(hunter,both_ways),greatest(hunter,both_ways)),'order';
 assert (select qualified_at from vvr.founders_1000_order() where player_id=both_ways)=base+interval '3 minutes';
 r:=public.vvr_founders_state(early);
 assert r='{"visible":false,"first1000":{"founder":true,"count":3,"limit":1000}}'::jsonb,r::text;
 -- The titles are written once, in order: places 1..3.
 assert (select jsonb_agg(player_id order by place) from vvr.founders_1000_titles)
  =(select jsonb_agg(player_id order by place) from vvr.founders_1000_order()),'granted in order';
 assert (select array_agg(place order by place) from vvr.founders_1000_titles)=array[1,2,3];
 -- The counter carries no names or ids.
 assert (select array_agg(k order by k) from jsonb_object_keys(r->'first1000') k)=array['count','founder','limit'];
 assert public.vvr_founders_state(hunter)#>>'{first1000,founder}'='true';
 foreach p in array array[idle,open_only,unverified,admin,tester] loop
  r:=public.vvr_founders_state(p);
  assert r#>>'{first1000,founder}'='false' and r#>>'{first1000,count}'='3',r::text;
 end loop;
 -- The login reply carries it too; an unknown player id simply holds no title.
 assert public.vvr_login_profile(hunter,null,null)#>>'{first1000,founder}'='true';
 assert public.vvr_founders_state(gen_random_uuid())#>>'{first1000,founder}'='false';
 -- Repeated logins never grant twice.
 for i in 1..5 loop perform public.vvr_founders_state(early); end loop;
 assert (select count(*) from vvr.founders_1000_titles)=3;

 -- Leaving and coming back changes nothing; neither does clearing analytics.
 delete from vvr.analytics_events; delete from vvr.analytics_daily;
 assert public.vvr_founders_state(early)#>>'{first1000,founder}'='true';

 -- Red diamonds keep their own meaning next to the title.
 insert into vvr.founders_wallets(player_id,red_cents) values(early,500)
  on conflict (player_id) do update set red_cents=excluded.red_cents;
 r:=public.vvr_founders_state(early);
 assert r->>'visible'='true' and r->>'red'='5' and r->>'founder'='true' and r#>>'{first1000,founder}'='true',r::text;
 delete from vvr.founders_wallets where player_id=early;

 -- Boundary 999–1001: 1001 more players finish the first boss one second apart; two of them at the same second
 -- (the tie goes to the smaller id). The first 1000 overall hold the title, the counter stops at 1000.
 founders_before:=(select jsonb_agg(player_id order by place) from vvr.founders_1000_order());
 for i in 1..1001 loop
  p:=vvr.resolve_player((7800000+i)::text,'Q'||i);
  insert into vvr.campaign_boss_attempts(player_id,client_attempt,hero,seed,started_at,checked_at,verified_at)
   values(p,gen_random_uuid(),'berserker',i,base,base,base+interval '1 hour'+make_interval(secs=>least(i,996)));
 end loop;
 select player_id into place_999 from vvr.founders_1000_order() where place=999;
 select player_id into place_1000 from vvr.founders_1000_order() where place=1000;
 select player_id into place_1001 from vvr.founders_1000_order() where place=1001;
 assert (select count(*) from vvr.founders_1000_order())=1004;
 -- The players who qualified first keep their places: later arrivals only queue behind them.
 assert (select jsonb_agg(player_id order by place) from vvr.founders_1000_order() where place<=3)=founders_before;
 -- Places 999–1004 share one second: ordered by id.
 assert (select bool_and(a.player_id<b.player_id) from vvr.founders_1000_order() a
  join vvr.founders_1000_order() b on b.place=a.place+1 where a.place between 999 and 1003);
 assert public.vvr_founders_state(place_999)#>>'{first1000,founder}'='true';
 assert public.vvr_founders_state(place_1000)#>>'{first1000,founder}'='true';
 r:=public.vvr_founders_state(place_1001);
 assert r='{"visible":false,"first1000":{"founder":false,"count":1000,"limit":1000}}'::jsonb,r::text;
 assert public.vvr_founders_state(early)#>>'{first1000,count}'='1000';
 assert (select count(*) from vvr.founders_1000_titles)=1000 and (select max(place) from vvr.founders_1000_titles)=1000;
 assert not exists(select from vvr.founders_1000_titles t where vvr.is_test_player(t.player_id)),'no admin or test titles';

 -- Permanent: a Founder later marked as a test account, or a late record with an earlier time, takes nothing away;
 -- all places are taken, so nobody else is added.
 insert into vvr.test_players(player_id,marked_by) values(hunter,'qa');
 p:=vvr.resolve_player('7899999','Late record');
 insert into vvr.campaign_boss_attempts(player_id,client_attempt,hero,seed,started_at,checked_at,verified_at)
  values(p,gen_random_uuid(),'ranger',9,base-interval '2 days',base,base-interval '2 days');
 assert public.vvr_founders_state(hunter)#>>'{first1000,founder}'='true';
 assert public.vvr_founders_state(p)#>>'{first1000,founder}'='false';
 assert public.vvr_founders_state(place_1000)#>>'{first1000,founder}'='true';
 assert (select count(*) from vvr.founders_1000_titles)=1000;

 -- Nothing in the economy moved: no wallets touched.
 assert (select coalesce(jsonb_agg(to_jsonb(w) order by w.player_id,w.resource),'[]') from vvr.wallets w)=wallets_before;

 -- Closing the campaign hides it again; the granted titles stay stored.
 update vvr.network_features set enabled=false where name='founders_1000';
 assert public.vvr_founders_state(early)='{"visible":false}'::jsonb;
 assert (select count(*) from vvr.founders_1000_titles)=1000;
 raise notice 'w066-founders-1000: ok';
end;
$$;
rollback;
