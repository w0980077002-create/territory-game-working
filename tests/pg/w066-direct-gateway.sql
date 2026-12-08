-- Direct gateway (Мастер-ТЗ №14). Variables: :player (uuid), :valid, :expired, :foreign (tokens from issueVvrSession).
\set ON_ERROR_STOP on
create or replace function pg_temp.expect_error(q text,code text) returns void language plpgsql as $$
begin
 begin execute q; exception when others then
  if sqlstate<>code then raise exception 'expected %, got % (%)',code,sqlstate,sqlerrm; end if; return; end;
 raise exception 'expected error % for %',code,q;
end$$;

-- 1. Tokens: only a valid, unexpired token signed with the Vault key names the player.
select vvr.session_player(:'valid')=:'player'::uuid as valid_token \gset
\if :valid_token \else \echo 'FAIL valid token' \quit \endif
do $$begin
 if vvr.session_player(current_setting('t.expired')) is not null then raise exception 'expired token accepted'; end if;
 if vvr.session_player(current_setting('t.foreign')) is not null then raise exception 'foreign-key token accepted'; end if;
 if vvr.session_player(current_setting('t.valid')||'x') is not null then raise exception 'tampered token accepted'; end if;
 if vvr.session_player(null) is not null or vvr.session_player('') is not null or vvr.session_player('a.b.c') is not null then
  raise exception 'malformed token accepted'; end if;
end$$;

-- 2. Rights: anon may call the gateway, not the helpers or the wrapped functions.
do $$begin
 if not has_function_privilege('anon','public.vvr_direct(text,text,jsonb)','execute') then raise exception 'anon cannot call gateway'; end if;
 if has_function_privilege('anon','vvr.session_player(text)','execute') then raise exception 'anon can call session_player'; end if;
 if has_function_privilege('anon','public.vvr_track(uuid,jsonb)','execute') then raise exception 'anon can call vvr_track'; end if;
 if has_function_privilege('anon','vvr.analytics_rollup(date)','execute') then raise exception 'anon can call rollup'; end if;
end$$;

set role anon;
select pg_temp.expect_error(format('select public.vvr_direct(%L,''track'',''{"events":[]}'')',current_setting('t.expired')),'PT401');
select pg_temp.expect_error(format('select public.vvr_direct(%L,''rewarded_claims'',''{}'')',current_setting('t.foreign')),'PT401');
select pg_temp.expect_error(format('select public.vvr_direct(%L,''admin_status'',''{}'')',current_setting('t.valid')),'PT400');
select pg_temp.expect_error(format('select public.vvr_direct(%L,''track'',''{"events":[],"x":1}'')',current_setting('t.valid')),'PT400');
select pg_temp.expect_error(format('select public.vvr_direct(%L,''boss_attack'',''{"requestId":"nope"}'')',current_setting('t.valid')),'PT400');

-- 3. track: one fight row and one summary row are stored; the summary with more wins than fights is dropped.
select public.vvr_direct(:'valid','track',jsonb_build_object('events',jsonb_build_array(
 jsonb_build_object('kind','battle','id',gen_random_uuid(),'session',gen_random_uuid(),'ago',0,'mode','campaign','win',true,'seconds',40,'stage',3),
 jsonb_build_object('kind','battles','id',gen_random_uuid(),'session',gen_random_uuid(),'ago',0,'mode','campaign','count',12,'wins',11,'seconds',480,'stage',9),
 jsonb_build_object('kind','battles','id',gen_random_uuid(),'session',gen_random_uuid(),'ago',0,'mode','farm','count',2,'wins',5,'seconds',10,'stage',9)
)))->>'stored' as stored \gset
reset role;
\if :{?stored} \endif
select :'stored'::int=2 as stored_ok \gset
\if :stored_ok \else \echo 'FAIL track stored' :stored \quit \endif

-- 4. rewarded_claims answers like the Edge Function.
set role anon;
select public.vvr_direct(:'valid','rewarded_claims','{}')->>'status'='ok' as claims_ok \gset
reset role;
\if :claims_ok \else \echo 'FAIL rewarded_claims' \quit \endif

-- 5. World boss through the gateway: closed feature → 403; open → state for this player.
update vvr.network_features set enabled=false where name='world_boss';
set role anon;
select pg_temp.expect_error(format('select public.vvr_direct(%L,''boss_state'',''{}'')',current_setting('t.valid')),'PT403');
reset role;
update vvr.network_features set enabled=true where name='world_boss';
set role anon;
select jsonb_typeof(public.vvr_direct(:'valid','boss_state','{}')->'serverNow')='string' as boss_ok \gset
reset role;
\if :boss_ok \else \echo 'FAIL boss_state' \quit \endif
-- One hit lands; an immediate second hit is the game's cooldown, answered as 409 with its code (as the Edge Function does).
set role anon;
select public.vvr_direct(:'valid','boss_attack',jsonb_build_object('requestId',gen_random_uuid()))->'hit' is not null as hit_ok \gset
select pg_temp.expect_error(format('select public.vvr_direct(%L,''boss_attack'',jsonb_build_object(''requestId'',gen_random_uuid()))',
 current_setting('t.valid')),'PT409');
reset role;
\if :hit_ok \else \echo 'FAIL boss_attack' \quit \endif

-- 6. Report and rollup count the summary: 1 + 12 campaign fights, 1 + 11 wins. Raw rows stay.
do $$declare r jsonb; n int; before int;
begin
 select count(*) into before from vvr.analytics_events where player_id=current_setting('t.player')::uuid;
 perform vvr.analytics_rollup((clock_timestamp() at time zone 'UTC')::date);
 select units into n from vvr.analytics_daily where player_id=current_setting('t.player')::uuid and kind='battles' and mode='campaign';
 if n<>12 then raise exception 'rollup battles % <> 12',n; end if;
 select sum(units) into n from vvr.analytics_daily where player_id=current_setting('t.player')::uuid and kind in ('battle','battles') and mode='campaign';
 if n<>13 then raise exception 'rollup fights % <> 13',n; end if;
 perform vvr.analytics_rollup((clock_timestamp() at time zone 'UTC')::date);
 select sum(units) into n from vvr.analytics_daily where player_id=current_setting('t.player')::uuid and kind in ('battle','battles');
 if n<>13 then raise exception 'rollup not idempotent: %',n; end if;
 select count(*) into n from vvr.analytics_events where player_id=current_setting('t.player')::uuid;
 if n<>before then raise exception 'rollup changed raw events'; end if;
end$$;
\echo 'ok direct gateway'
