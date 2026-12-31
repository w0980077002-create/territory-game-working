-- No client-facing mint or repair RPC. Only a trusted issuance/upgrade transaction
-- may authorise a changed manifest. An existing backup is NOT an ownership proof.
create table vvr.personal_gear_guard (
 player_id uuid primary key references vvr.players(id),
 manifest jsonb not null check(jsonb_typeof(manifest)='object' and manifest<>'{}'),
 approved_revision integer not null check(approved_revision>0),
 foreign key(player_id,approved_revision) references vvr.solo_snapshots(player_id,revision)
   deferrable initially deferred
);
alter table vvr.personal_gear_guard enable row level security;
revoke all on vvr.personal_gear_guard from public,anon,authenticated,service_role;

create function vvr.personal_items(doc jsonb) returns jsonb
language plpgsql immutable set search_path=pg_catalog as $$
declare
 h jsonb:=doc#>'{saga,box,hunt}';
 items jsonb:='{}'; item jsonb; pos text; k text; made jsonb;
begin
 for pos,item in
   select null::text,value from jsonb_array_elements(case when jsonb_typeof(doc->'inventory')='array' then doc->'inventory' else '[]' end)
   union all select null::text,value from jsonb_array_elements(case when jsonb_typeof(doc->'pendingLoot')='array' then doc->'pendingLoot' else '[]' end)
   union all select key,value from jsonb_each(case when jsonb_typeof(doc->'equipment')='object' then doc->'equipment' else '{}' end)
 loop
  k:=item->>'id';
  if k ~ '^(sun|crag|jade)-(boots|helmet|armor|shield|cloak|weapon)$' or
     item->>'perk'='hero' or item->>'set' in ('sun','crag','jade') then
   if k is null or k !~ '^(sun|crag|jade)-(boots|helmet|armor|shield|cloak|weapon)$'
     or items ? k or item->>'perk' is distinct from 'hero'
     or item->>'slot' is distinct from split_part(k,'-',2)
     or item->>'set' is distinct from split_part(k,'-',1)
     or (pos is not null and pos<>item->>'slot')
     or jsonb_typeof(item->'upgrade') is distinct from 'number'
     or jsonb_typeof(item->'level') is distinct from 'number'
     or (item->>'upgrade')::numeric<0 or (item->>'level')::numeric<1 then
    raise exception 'invalid_personal_item' using errcode='22023';
   end if;
   items:=items||jsonb_build_object(k,item);
  end if;
 end loop;
 if h is null and items='{}' then return items; end if;
 made:=h->'made';
 if coalesce(h->>'target','') not in ('sun','crag','jade') or jsonb_typeof(made) is distinct from 'array'
   or jsonb_array_length(made)<>(select count(*) from jsonb_object_keys(items))
   or exists(select from jsonb_object_keys(items) id where not (made ? id)) then
  raise exception 'invalid_personal_receipt' using errcode='22023';
 end if;
 return items;
end $$;

create function vvr.guard_gear_snapshot() returns trigger language plpgsql security definer
 set search_path=pg_catalog as $$
declare approved jsonb; actual jsonb; prior jsonb;
begin
 -- Same owner lock as snapshot_store, including writers that insert directly.
 perform 1 from vvr.players where id=new.player_id for update;
 select manifest into approved from vvr.personal_gear_guard where player_id=new.player_id;
 actual:=vvr.personal_items(new.raw::jsonb);
 if approved is null then
  select raw::jsonb into prior from vvr.solo_snapshots where player_id=new.player_id order by revision desc limit 1;
  -- A pre-migration account with evidence of gear needs explicit verification.
  -- Never initialise the protected record from a user-supplied snapshot.
  if actual<>'{}' or (prior is not null and vvr.personal_items(prior)<>'{}') then
   raise exception 'personal_gear_unverified' using errcode='23505';
  end if;
 elsif current_setting('vvr.gear_request',true) is distinct from new.request_id::text then
  raise exception 'personal_gear_legacy_writer' using errcode='23505';
 elsif actual<>approved then
  raise exception 'personal_gear_changed' using errcode='23505';
 end if;
 return new;
end $$;
create trigger guard_gear_snapshot before insert on vvr.solo_snapshots
 for each row execute function vvr.guard_gear_snapshot();

-- Compatibility gate for a verified Edge session. The transaction-local marker
-- is not proof of ownership. The trigger still compares every item to the seal.
create function public.vvr_snapshot_store_guarded(p_player uuid,p_expected integer,p_request uuid,p_raw text)
returns integer language plpgsql security invoker set search_path=pg_catalog as $$
declare result integer;
begin
 perform set_config('vvr.gear_request',p_request::text,true);
 result:=vvr.snapshot_store(p_player,p_expected,p_request,p_raw);
 perform set_config('vvr.gear_request','',true);
 return result;
end $$;
revoke all on function public.vvr_snapshot_store_guarded(uuid,integer,uuid,text) from public,anon,authenticated;
grant execute on function public.vvr_snapshot_store_guarded(uuid,integer,uuid,text) to service_role;

-- Internal only. Caller must have independently verified all items and costs.
-- Never callable by Edge or a game role. Commit the exact recovery image and
-- protection together, or roll both back on conflict, replay or failed insert.
create function vvr.seal_gear_snapshot(owner_id uuid,expected integer,request uuid,body text)
returns integer language plpgsql set search_path=pg_catalog as $$
declare items jsonb; prior jsonb; saved integer;
begin
 perform 1 from vvr.players where id=owner_id for update;
 items:=vvr.personal_items(body::jsonb);
 select manifest into prior from vvr.personal_gear_guard where player_id=owner_id;
 if items='{}' or exists(select from jsonb_each(prior) i where not(items ? i.key)
  or (items->i.key->>'upgrade')::numeric<(i.value->>'upgrade')::numeric
  or (items->i.key->>'level')::numeric<(i.value->>'level')::numeric) then
  raise exception 'personal_gear_regression' using errcode='22023';
 end if;
 if expected is distinct from (select coalesce(max(revision),0) from vvr.solo_snapshots where player_id=owner_id)
    or exists(select from vvr.solo_snapshots where player_id=owner_id and request_id=request) then
  raise exception 'snapshot_revision_conflict' using errcode='23505';
 end if;
 insert into vvr.personal_gear_guard values(owner_id,items,expected+1)
 on conflict(player_id) do update set manifest=excluded.manifest,approved_revision=excluded.approved_revision;
 saved:=public.vvr_snapshot_store_guarded(owner_id,expected,request,body);
 if saved=expected then
  update vvr.personal_gear_guard set approved_revision=saved where player_id=owner_id;
 end if;
 return saved;
end $$;
revoke all on function vvr.personal_items(jsonb),vvr.guard_gear_snapshot(),
 vvr.seal_gear_snapshot(uuid,integer,uuid,text) from public,anon,authenticated,service_role;
