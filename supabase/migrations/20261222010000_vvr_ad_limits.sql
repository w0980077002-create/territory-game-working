-- More voluntary rewarded views a day (owner, 22.12.2026): 37 instead of 20. The bonus of one view, the provider's
-- confirmation, one receipt per view and the Privileges limit are unchanged.
create or replace function vvr.ad_place_limit(p_place text)
returns integer language sql immutable set search_path=pg_catalog as $$
 select case p_place when 'privileges' then 10 when 'dragon' then 4 when 'pve' then 5
  when 'daily' then 3 when 'forge' then 3 when 'companions' then 3 when 'horn' then 3 when 'wings' then 3 when 'dark' then 3
  else 0 end
$$;
