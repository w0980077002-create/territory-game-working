-- Disposable PostgreSQL 17 only, run via psql -X -v ON_ERROR_STOP=1 -f.
begin;
create role anon;
create role authenticated;
create role service_role;
create schema vvr;
create table vvr.arena_publishers(name text,token_hash text);
create table vvr.players(id uuid primary key,telegram_id text);
create table vvr.solo_snapshots(player_id uuid,revision int,raw text);
insert into vvr.arena_publishers values('railway','fixture');
insert into vvr.players values('00000000-0000-4000-8000-000000000001','1001'),('00000000-0000-4000-8000-000000000002','1002');
insert into vvr.solo_snapshots values
 ('00000000-0000-4000-8000-000000000001',1,'{"version":1,"level":1}'),
 ('00000000-0000-4000-8000-000000000001',2,'{"version":1,"level":35,"inventory":[],"gold":99,"saga":{"box":{"hunt":{"made":["sun-boots"]},"private":1}}}'),
 ('00000000-0000-4000-8000-000000000002',3,'{"version":1,"level":99}');
\ir ../../supabase/migrations/20261227010000_vvr_arena_gear.sql
do $$
begin
 assert not has_function_privilege('anon','public.vvr_arena_gear(text,text,uuid)','execute');
 assert not has_function_privilege('authenticated','public.vvr_arena_gear(text,text,uuid)','execute');
end $$;
set local role service_role;
do $$
declare projected jsonb;
begin
 begin
  perform public.vvr_arena_gear('wrong','1001');
  raise exception 'accepted untrusted publisher';
 exception when insufficient_privilege then null;
 end;
 projected:=public.vvr_arena_gear('fixture','1001');
 assert projected->>'level'='35';
 assert projected#>>'{saga,box,hunt,made,0}'='sun-boots';
 assert not projected ?| array['inventory','gold'];
 assert projected#>'{saga,box,private}' is null;
 assert public.vvr_arena_gear('fixture','1003') is null;
end $$;
reset role;
do $$
declare
 owner_id uuid:='00000000-0000-4000-8000-000000000001';
 a uuid; b uuid; before_rows jsonb;
 profile jsonb:='{"version":1,"level":36,"inventory":[],"gold":999,"saga":{"box":{"hunt":{"made":["sun-boots"]}}}}';
begin
 assert not has_function_privilege('authenticated','public.vvr_stage_arena_gear(uuid,jsonb)','execute');
 -- Two devices in both orders, with a genuine recovery write racing the second pair.
 for i in 1..2 loop
  perform public.vvr_arena_gear('fixture','1001');
  if i=2 then
   insert into vvr.solo_snapshots values(owner_id,3,'{"version":1,"level":99}');
  end if;
  select jsonb_agg(s order by revision) into before_rows from vvr.solo_snapshots s where player_id=owner_id;
  a:=public.vvr_stage_arena_gear(owner_id,profile||jsonb_build_object('level',case i when 1 then 36 else 80 end));
  b:=public.vvr_stage_arena_gear(owner_id,profile||jsonb_build_object('level',case i when 1 then 80 else 36 end));
  assert a<>b;
  assert public.vvr_arena_gear('fixture','1001',a)->>'level'=case i when 1 then '36' else '80' end;
  assert public.vvr_arena_gear('fixture','1001',b)->>'level'=case i when 1 then '80' else '36' end;
  assert public.vvr_arena_gear('fixture','1002',a) is null;
  assert not public.vvr_arena_gear('fixture','1001',a) ?| array['gold','inventory'];
  assert before_rows=(select jsonb_agg(s order by revision) from vvr.solo_snapshots s where player_id=owner_id);
 end loop;
 assert public.vvr_stage_arena_gear(owner_id,profile)=b;
 assert (select count(*) from vvr.arena_gear_checks)=2;
 update vvr.arena_gear_checks set expires_at=now() where receipt=b;
 assert public.vvr_arena_gear('fixture','1001',b) is null;
 assert public.vvr_arena_gear('fixture','1001')->>'level'='99';
end $$;
rollback;
