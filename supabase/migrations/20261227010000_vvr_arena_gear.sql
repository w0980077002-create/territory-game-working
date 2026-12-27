-- Short-lived validation inputs only. No writes to Solo recovery snapshots.
create table vvr.arena_gear_checks (
 player_id uuid not null references vvr.players(id) on delete cascade,
 receipt uuid not null default gen_random_uuid(),
 expires_at timestamptz not null default now()+interval '2 minutes',
 inputs jsonb not null,
 primary key (player_id,receipt)
);
alter table vvr.arena_gear_checks enable row level security;
revoke all on vvr.arena_gear_checks from public,anon,authenticated,service_role;

create function vvr.arena_gear_inputs(saved jsonb)
returns jsonb language sql immutable set search_path=pg_catalog
as $$
 select (select jsonb_object_agg(key,value) from jsonb_each(saved)
  where key in ('version','level','heroClass','equipment','progression','skills','talents',
   'companions','runes','relic','darkFloor','stage','bosses'))
  ||jsonb_build_object('saga',jsonb_build_object('n','{}'::jsonb,'box',
    (select jsonb_object_agg(key,value) from jsonb_each(saved#>'{saga,box}')
     where key in ('hunt','dgear','gems','relics','squad','runes','pets','spec','honor','wings'))))
$$;
revoke all on function vvr.arena_gear_inputs(jsonb) from public,anon,authenticated,service_role;

-- p_player comes from the verified W066 session. Identical submissions reuse
-- their receipt, distinct devices never replace each other's inputs.
create function public.vvr_stage_arena_gear(p_player uuid,p_snapshot jsonb)
returns uuid language plpgsql security definer set search_path=pg_catalog
as $$
declare
 data jsonb;
 result uuid;
begin
 if p_player is null or p_snapshot->>'version' is distinct from '1'
    or jsonb_typeof(p_snapshot#>'{saga,box,hunt,made}') is distinct from 'array'
    or octet_length(p_snapshot::text)>524288 then
  raise exception 'invalid_loadout' using errcode='22023';
 end if;
 data:=vvr.arena_gear_inputs(p_snapshot);
 perform pg_advisory_xact_lock(hashtextextended(p_player::text,254));
 delete from vvr.arena_gear_checks where player_id=p_player and expires_at<=now();
 select receipt into result from vvr.arena_gear_checks where player_id=p_player and inputs=data;
 if found then return result; end if;
 if (select count(*) from vvr.arena_gear_checks where player_id=p_player)>=8 then
  raise exception 'loadout_limit' using errcode='22023';
 end if;
 insert into vvr.arena_gear_checks(player_id,inputs) values(p_player,data) returning receipt into result;
 return result;
end;
$$;

create function public.vvr_arena_gear(p_token_hash text,p_telegram text,p_receipt uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog
as $$
declare
 saved jsonb;
begin
 if not exists(select from vvr.arena_publishers where name='railway' and token_hash=p_token_hash) then
  raise exception 'arena_publisher_required' using errcode='42501';
 end if;
 if p_receipt is not null then
  return (select c.inputs from vvr.arena_gear_checks c join vvr.players p on p.id=c.player_id
   where p.telegram_id=p_telegram and c.receipt=p_receipt and c.expires_at>now());
 end if;
 select s.raw::jsonb into saved from vvr.players p
 join vvr.solo_snapshots s on s.player_id=p.id
 where p.telegram_id=p_telegram order by s.revision desc limit 1;
 if saved is null or saved->>'version' is distinct from '1' then return null; end if;
 return vvr.arena_gear_inputs(saved);
end;
$$;
revoke all on function public.vvr_arena_gear(text,text,uuid),public.vvr_stage_arena_gear(uuid,jsonb)
 from public,anon,authenticated;
grant execute on function public.vvr_arena_gear(text,text,uuid),public.vvr_stage_arena_gear(uuid,jsonb)
 to service_role;
