-- Disposable PostgreSQL 17 only, run via psql -X -v ON_ERROR_STOP=1 -f.
begin;
create role anon;
create role authenticated;
create role service_role;
create schema vvr;
create table vvr.arena_publishers(name text,token_hash text);
create table vvr.players(id int,telegram_id text);
create table vvr.solo_snapshots(player_id int,revision int,raw text);
insert into vvr.arena_publishers values('railway','fixture');
insert into vvr.players values(1,'1001'),(2,'1002');
insert into vvr.solo_snapshots values
 (1,1,'{"version":1,"level":1}'),
 (1,2,'{"version":1,"level":35,"inventory":[],"gold":99,"saga":{"box":{"hunt":{"made":["sun-boots"]},"private":1}}}'),
 (2,3,'{"version":1,"level":99}');
\ir ../../supabase/migrations/20261227010000_vvr_arena_gear.sql
do $$
begin
 assert not has_function_privilege('anon','public.vvr_arena_gear(text,text)','execute');
 assert not has_function_privilege('authenticated','public.vvr_arena_gear(text,text)','execute');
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
rollback;
