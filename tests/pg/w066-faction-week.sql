-- Entire test rolls back; no production access, rewards or persistent test data.
begin;
set local plpgsql.check_asserts=on;
do $$
declare
 w date:=date_trunc('week',statement_timestamp() at time zone 'UTC')::date;
 base timestamptz:=w::timestamp at time zone 'UTC';
 week_text text:=to_char(w,'YYYY-MM-DD');
 a uuid:=vvr.resolve_player('99381001','Faction A');
 b uuid:=vvr.resolve_player('99381002','Faction B');
 idle uuid:=vvr.resolve_player('99381003','Idle');
 tester uuid:=vvr.resolve_player('99381004','Test');
 unfinished uuid:=vvr.resolve_player('99381005','Unfinished');
 prior uuid:=vvr.resolve_player('99381006','Prior');
 e uuid; live uuid; r jsonb; wallets jsonb; admin uuid;
begin
 assert not has_table_privilege('service_role','vvr.faction_week_choices','INSERT');
 assert not has_table_privilege('authenticated','vvr.faction_week_choices','SELECT');
 assert not has_function_privilege('anon','public.vvr_faction_week(uuid,text,text)','EXECUTE');
 assert not has_function_privilege('service_role','vvr.faction_week_qualified(date)','EXECUTE');
 assert has_function_privilege('service_role','public.vvr_faction_week(uuid,text,text)','EXECUTE');
 assert public.vvr_faction_week(a,'viking',week_text)='{"enabled":false}'::jsonb;
 assert not exists(select 1 from vvr.faction_week_choices);
 update vvr.network_features set enabled=true where name='faction_week';
 insert into vvr.test_players(player_id,marked_by) values(tester,'qa');
 wallets:=(select coalesce(jsonb_agg(to_jsonb(v) order by v.player_id,v.resource),'[]') from vvr.wallets v);
 r:=public.vvr_faction_week(a,'viking',week_text);
 assert r->>'faction'='viking' and r->>'viking'='0' and r->>'qualified'='false',r::text;
 assert public.vvr_faction_week(a,'viking',week_text)->>'selection'='ok';
 r:=public.vvr_faction_week(a,'rome',week_text);
 assert r->>'selection'='locked' and r->>'faction'='viking',r::text;
 assert public.vvr_faction_week(b,'rome',to_char(w-7,'YYYY-MM-DD'))->>'selection'='week_changed';
 assert public.vvr_faction_week(b)->>'faction' is null;
 assert public.vvr_faction_week(tester,'rome',week_text)->>'selection'='excluded';
 select player_id into admin from vvr.admin_access limit 1;
 if admin is null then
  admin:=vvr.resolve_player('99381007','Admin');
  insert into vvr.admin_access(player_id,role) values(admin,'owner');
 end if;
 assert public.vvr_faction_week(admin,'rome',week_text)->>'selection'='excluded';
 perform public.vvr_faction_week(b,'rome',week_text);
 perform public.vvr_faction_week(idle,'rome',week_text);
 perform public.vvr_faction_week(unfinished,'viking',week_text);
 perform public.vvr_faction_week(prior,'viking',week_text);
 -- Only verified_at qualifies; previous week and unchecked attempts do not.
 insert into vvr.campaign_boss_attempts(player_id,client_attempt,hero,seed,started_at,checked_at,verified_at) values
 (a,gen_random_uuid(),'berserker',1,base,base,base),
 (unfinished,gen_random_uuid(),'ranger',3,base,base,null),
 (prior,gen_random_uuid(),'ranger',4,base-interval '1 day',base-interval '1 day',base-interval '1 second');
 -- Finished world boss plus real hit qualifies. A repeated hit or two qualifying modes still count only once.
 update vvr.world_boss_events set status='expired',finished_at=statement_timestamp() where status='open';
 insert into vvr.world_boss_events(title,boss,starts_at,ends_at,max_hp,hp,status,config,finished_at)
 values('Faction finished','fenrir',base,base+interval '1 day',1000,400,'expired','{}',base+interval '1 minute') returning id into e;
 insert into vvr.world_boss_events(title,boss,starts_at,ends_at,max_hp,hp,status,config)
 values('Faction running','fenrir',base,base+interval '10 days',1000,900,'open','{}') returning id into live;
 insert into vvr.world_boss_participants(event_id,player_id,display_name,total_damage,total_hits) values
 (e,a,'A',10,1),(e,b,'B',10,2),(e,idle,'Idle',0,0),(live,unfinished,'Unfinished',10,1);
 insert into vvr.world_boss_hits(event_id,player_id,request_id,damage,critical,killing,hit_at) values
 (e,a,gen_random_uuid(),10,false,false,base),(e,b,gen_random_uuid(),5,false,false,base),
 (e,b,gen_random_uuid(),5,false,false,base),(live,unfinished,gen_random_uuid(),10,false,false,base);
 r:=public.vvr_faction_week(a);
 assert r->>'viking'='1' and r->>'rome'='1' and r->>'qualified'='true',r::text;
 assert public.vvr_faction_week(idle)->>'qualified'='false';
 -- Last week's score: null until somebody scored in it; an unverified choice adds nothing.
 assert r ? 'last' and jsonb_typeof(r->'last')='null',r::text;
 insert into vvr.faction_week_choices(week_start,player_id,faction) values(w-7,prior,'rome'),(w-7,idle,'viking');
 assert public.vvr_faction_week(a)->'last'='{"viking":0,"rome":1}'::jsonb;
 assert (select count(*) from vvr.faction_week_choices where player_id=a)=1;
 -- A new week has independent membership; boundary is start inclusive, end exclusive.
 insert into vvr.faction_week_choices(week_start,player_id,faction) values(w+7,a,'rome');
 assert not exists(select 1 from vvr.faction_week_qualified(w+7));
 update vvr.campaign_boss_attempts set verified_at=base+interval '7 days' where player_id=a;
 assert (select count(*) from vvr.faction_week_qualified(w+7))=1;
 assert (select faction from vvr.faction_week_qualified(w+7) where player_id=a)='rome';
 insert into vvr.test_players(player_id,marked_by) values(b,'qa');
 assert public.vvr_faction_week(a)->>'rome'='0';
 begin perform public.vvr_faction_week(a,'bad',week_text); raise exception 'invalid accepted'; exception when invalid_parameter_value then null; end;
 update vvr.network_features set enabled=false where name='faction_week';
 assert public.vvr_faction_week(a)='{"enabled":false}'::jsonb;
 assert wallets=(select coalesce(jsonb_agg(to_jsonb(v) order by v.player_id,v.resource),'[]') from vvr.wallets v);
end$$;
rollback;
