-- Read only. The match server reconstructs the build from the most recent
-- authenticated backup; no public RPC, inventory, wallet or reward mutations.
create function public.vvr_arena_gear(p_token_hash text,p_telegram text)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog
as $$
declare
 saved jsonb;
 boxes jsonb;
begin
 if not exists(select from vvr.arena_publishers where name='railway' and token_hash=p_token_hash) then
  raise exception 'arena_publisher_required' using errcode='42501';
 end if;
 select s.raw::jsonb into saved from vvr.players p
 join vvr.solo_snapshots s on s.player_id=p.id
 where p.telegram_id=p_telegram order by s.revision desc limit 1;
 if saved is null or saved->>'version' is distinct from '1' then return null; end if;
 select jsonb_object_agg(key,value) into boxes from jsonb_each(saved#>'{saga,box}')
 where key in ('hunt','dgear','gems','relics','squad','runes','pets','spec','honor','wings');
 return (select jsonb_object_agg(key,value) from jsonb_each(saved)
  where key in ('version','level','heroClass','equipment','progression','skills','talents',
   'companions','runes','relic','darkFloor','stage','bosses'))
  ||jsonb_build_object('saga',jsonb_build_object('box',boxes,'n','{}'::jsonb));
end;
$$;
revoke all on function public.vvr_arena_gear(text,text) from public,anon,authenticated;
grant execute on function public.vvr_arena_gear(text,text) to service_role;
