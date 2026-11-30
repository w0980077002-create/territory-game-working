-- Voluntary rewarded ads in several places of the game. Each place has its own daily limit of provider-confirmed views
-- (UTC day); the Privileges place keeps its own 10 whatever the other places use. The protection is unchanged: a view
-- counts only on Monetag's postback with our secret, zone and a paid event, one receipt per view, attempts live 10 minutes.
alter table vvr.rewarded_impressions add column place text not null default 'privileges'
 check (place in ('privileges','dragon','daily','pve','forge','companions','horn','wings','dark'));
-- The existing index rewarded_impressions_player(player_id,completed_on,created_at) stays; this one serves the per-place counts.
create index rewarded_impressions_place on vvr.rewarded_impressions(player_id,completed_on,place,created_at);

create function vvr.ad_place_limit(p_place text)
returns integer language sql immutable set search_path=pg_catalog as $$
 select case p_place when 'privileges' then 10 when 'dragon' then 2 when 'pve' then 2
  when 'daily' then 1 when 'forge' then 1 when 'companions' then 1 when 'horn' then 1 when 'wings' then 1 when 'dark' then 1
  else 0 end
$$;

create function vvr.ad_views_today(p_player uuid,p_place text)
returns integer language sql stable set search_path=pg_catalog as $$
 select count(*)::integer from vvr.rewarded_impressions
  where player_id=p_player and place=p_place and completed_on=(clock_timestamp() at time zone 'UTC')::date
$$;

create function public.vvr_rewarded_ad_begin(p_player uuid,p_place text)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare attempt uuid;
begin
 if vvr.ad_place_limit(p_place)=0 then return null; end if;
 perform 1 from vvr.players where id=p_player for no key update;
 if not found or not vvr.network_allowed(p_player,'rewarded_ads') then return null; end if;
 if vvr.ad_views_today(p_player,p_place)>=vvr.ad_place_limit(p_place) then return null; end if;
 select id into attempt from vvr.rewarded_impressions where player_id=p_player and place=p_place and completed_on is null
  and created_at>clock_timestamp()-interval '10 minutes' order by created_at desc limit 1;
 if found then return attempt; end if;
 insert into vvr.rewarded_impressions(player_id,place) values(p_player,p_place) returning id into attempt;
 return attempt;
end;
$$;

-- The one-argument form stays for clients that do not name a place yet: it is the Privileges place.
create or replace function public.vvr_rewarded_ad_begin(p_player uuid)
returns uuid language sql security definer set search_path=pg_catalog as $$
 select public.vvr_rewarded_ad_begin(p_player,'privileges')
$$;

create or replace function public.vvr_rewarded_ad_finish(p_attempt uuid,p_receipt text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare player uuid; impression vvr.rewarded_impressions; today date:=(clock_timestamp() at time zone 'UTC')::date;
begin
 if p_receipt is null or char_length(p_receipt) not between 1 and 128 then return false; end if;
 select player_id into player from vvr.rewarded_impressions where id=p_attempt;
 if not found then return false; end if;
 perform 1 from vvr.players where id=player for no key update;
 select * into strict impression from vvr.rewarded_impressions where id=p_attempt for update;
 if impression.completed_on is not null then return impression.provider_receipt=p_receipt; end if;
 if not vvr.network_allowed(player,'rewarded_ads') or impression.created_at<clock_timestamp()-interval '10 minutes'
  or vvr.ad_views_today(player,impression.place)>=vvr.ad_place_limit(impression.place) then return false; end if;
 begin
  update vvr.rewarded_impressions set completed_on=today,provider_receipt=p_receipt where id=p_attempt;
 exception when unique_violation then return false;
 end;
 return true;
end;
$$;

-- Confirmed views of today and yesterday, numbered within their day and place; the game applies each once by its id.
create or replace function public.vvr_rewarded_ad_receipts(p_player uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(jsonb_build_object('attempt',id,'day',completed_on,'place',place,'n',n) order by completed_on,place,n),'[]'::jsonb) from (
  select id,completed_on,place,row_number() over (partition by completed_on,place order by created_at,id) n
  from vvr.rewarded_impressions where player_id=p_player and completed_on is not null
   and completed_on>=(clock_timestamp() at time zone 'UTC')::date-1) r
$$;

create function public.vvr_rewarded_ad_left(p_player uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select jsonb_object_agg(place,greatest(vvr.ad_place_limit(place)-vvr.ad_views_today(p_player,place),0))
  from unnest(array['privileges','dragon','daily','pve','forge','companions','horn','wings','dark']) place
$$;

revoke all on function vvr.ad_place_limit(text),vvr.ad_views_today(uuid,text),public.vvr_rewarded_ad_begin(uuid,text),
 public.vvr_rewarded_ad_begin(uuid),public.vvr_rewarded_ad_finish(uuid,text),public.vvr_rewarded_ad_receipts(uuid),
 public.vvr_rewarded_ad_left(uuid) from public,anon,authenticated,service_role;
grant execute on function public.vvr_rewarded_ad_begin(uuid,text),public.vvr_rewarded_ad_begin(uuid),
 public.vvr_rewarded_ad_finish(uuid,text),public.vvr_rewarded_ad_receipts(uuid),public.vvr_rewarded_ad_left(uuid) to service_role;
notify pgrst,'reload schema';
