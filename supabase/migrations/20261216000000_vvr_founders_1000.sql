-- FOUNDERS 1000 (#81, rules approved in issue comment 7773394831): the first 1000 confirmed real players get the
-- permanent cosmetic title «Основатель» / Founder. It is a title only: no currency, chests, boosts, CP or trade.
--
-- Nothing is written for it. The list is computed on every read from records the server already keeps and never
-- clears, so analytics cleanup cannot change it and no history is invented:
--  * vvr.players: one row per Telegram account, created only by the server after a signed Telegram login;
--  * the first server-confirmed completed PvE battle, whichever came first:
--    - campaign_boss_attempts.verified_at: the first campaign boss, replayed and confirmed by the server, set once;
--    - the end (finished_at) of a world boss event the player hit; every hit's damage is computed by the server.
-- Admins and accounts the owner marked as test ones (vvr.is_test_player) never count. One title per player id.
-- Order: the time of the qualifying battle, ties broken by the player id; the first 1000 are Founders.
--
-- Permanence: once a player is placed, the title is written to vvr.founders_1000_titles (player, place, time) and
-- never recalculated, so later test marks or late records cannot take it away. Places are handed out under a lock,
-- in the computed order, only while the campaign is open, and never beyond 1000. The table holds nothing else.
--
-- Hidden until the owner opens the campaign (network_features 'founders_1000', off here): nothing is promised early.

insert into vvr.network_features(name,enabled) values ('founders_1000',false) on conflict do nothing;

/** Every qualified player with the time of the first qualifying battle, earliest first. Server use only. */
create function vvr.founders_1000_order()
returns table(player_id uuid,qualified_at timestamptz,place bigint)
language sql stable security definer set search_path=pg_catalog as $$
 with proof as (
  select a.player_id,a.verified_at as at from vvr.campaign_boss_attempts a where a.verified_at is not null
  union all
  select p.player_id,min(e.finished_at) from vvr.world_boss_participants p
   join vvr.world_boss_events e on e.id=p.event_id
   where e.finished_at is not null
    and exists(select from vvr.world_boss_hits h where h.event_id=p.event_id and h.player_id=p.player_id)
   group by p.player_id
 ), firsts as (
  select f.player_id,min(f.at) as at from proof f
   join vvr.players pl on pl.id=f.player_id
   where not vvr.is_test_player(f.player_id)
   group by f.player_id
 )
 select f.player_id,f.at,row_number() over (order by f.at,f.player_id) from firsts f
$$;

/** Granted titles: append-only, one row per player, places 1..1000. Only the functions below write it. */
create table vvr.founders_1000_titles (
 player_id uuid primary key references vvr.players(id),
 place int not null unique check (place between 1 and 1000),
 qualified_at timestamptz not null,
 granted_at timestamptz not null default clock_timestamp()
);
alter table vvr.founders_1000_titles enable row level security;
alter table vvr.founders_1000_titles force row level security;
revoke all on vvr.founders_1000_titles from public,anon,authenticated,service_role;

/** Hands out free places to qualified players not yet placed, earliest first. One caller at a time. */
create function vvr.founders_1000_grant()
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare v_taken int;
begin
 if (select count(*) from vvr.founders_1000_titles)>=1000 then return; end if;
 perform pg_advisory_xact_lock(hashtext('vvr.founders_1000'));
 v_taken:=(select count(*) from vvr.founders_1000_titles);
 if v_taken>=1000 then return; end if;
 insert into vvr.founders_1000_titles(player_id,place,qualified_at)
  select o.player_id,v_taken+row_number() over (order by o.place),o.qualified_at
   from vvr.founders_1000_order() o
   where not exists(select from vvr.founders_1000_titles t where t.player_id=o.player_id)
   order by o.place limit 1000-v_taken;
end;
$$;

/** The FOUNDERS 1000 part of the login reply: the public counter (granted titles, at most 1000; no names or ids)
 * and whether this player holds the title. Null while the campaign is closed. */
create function vvr.founders_1000_state(p_player uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
 if not coalesce((select enabled from vvr.network_features where name='founders_1000'),false) then return null; end if;
 perform vvr.founders_1000_grant();
 return jsonb_build_object('founder',exists(select from vvr.founders_1000_titles where player_id=p_player),
  'count',(select count(*) from vvr.founders_1000_titles),'limit',1000);
end;
$$;

/** Same S$s FOUNDERS state as before (red diamonds), plus `first1000` while that campaign is open.
 * Older games ignore the extra key; `visible` keeps its old meaning. */
create or replace function public.vvr_founders_state(p_player uuid)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog as $$
declare v_cents bigint:=coalesce((select red_cents from vvr.founders_wallets where player_id=p_player),0);
 v_open boolean:=coalesce((select enabled from vvr.founders_controls where id),false)
  and coalesce((select enabled from vvr.founders_access where player_id=p_player),false);
 v_first jsonb:=vvr.founders_1000_state(p_player); v_state jsonb;
begin
 if v_cents=0 and not v_open then v_state:='{"visible":false}';
 else v_state:=jsonb_build_object('visible',true,'red',vvr.founders_red_text(v_cents),'founder',v_cents>0,'open',v_open);
 end if;
 return case when v_first is null then v_state else v_state||jsonb_build_object('first1000',v_first) end;
end;
$$;

revoke all on function vvr.founders_1000_order(),vvr.founders_1000_grant(),vvr.founders_1000_state(uuid) from public,anon,authenticated,service_role;
revoke all on function public.vvr_founders_state(uuid) from public,anon,authenticated,service_role;
grant execute on function public.vvr_founders_state(uuid) to service_role;
