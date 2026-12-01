-- Rewarded ads: a view counts when BOTH confirmations exist for the same attempt:
--  1. Monetag's server postback with our secret, zone and attempt id; paid ('valued') or unpaid ('non_valued') impressions;
--  2. the game's report that the Monetag SDK finished showing that attempt (its show() promise resolved).
-- Neither alone gives anything: a client report without a postback is never counted, and a postback for a show the SDK
-- did not finish (error, closed, no fill) is not counted either. One receipt per attempt and the daily limit per place
-- stay as they were; the limit is checked when the view completes. Paid and unpaid views are recorded apart.
alter table vvr.rewarded_impressions
 add column valued boolean,
 add column price numeric(12,6) check (price is null or price>=0),
 add column postback_at timestamptz,
 add column client_done_at timestamptz;
-- Views completed before this change were all paid postbacks.
update vvr.rewarded_impressions set valued=true,postback_at=created_at,client_done_at=created_at
 where completed_on is not null and postback_at is null;

-- Completes the view when both confirmations are in and the place's limit allows; returns whether it is complete.
create function vvr.ad_try_complete(p_attempt uuid)
returns boolean language plpgsql set search_path=pg_catalog as $$
declare i vvr.rewarded_impressions;
begin
 select * into i from vvr.rewarded_impressions where id=p_attempt;
 if i.completed_on is not null then return true; end if;
 if i.postback_at is null or i.client_done_at is null then return false; end if;
 if vvr.ad_views_today(i.player_id,i.place)>=vvr.ad_place_limit(i.place) then return false; end if;
 update vvr.rewarded_impressions set completed_on=(clock_timestamp() at time zone 'UTC')::date where id=p_attempt;
 return true;
end;
$$;

-- Monetag postback. Answers true when the postback is accepted (also when it only waits for the game's report).
create function public.vvr_rewarded_ad_finish(p_attempt uuid,p_receipt text,p_valued boolean,p_price numeric)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare player uuid; i vvr.rewarded_impressions;
begin
 if p_receipt is null or char_length(p_receipt) not between 1 and 128 or p_valued is null then return false; end if;
 select player_id into player from vvr.rewarded_impressions where id=p_attempt;
 if not found then return false; end if;
 perform 1 from vvr.players where id=player for no key update;
 select * into strict i from vvr.rewarded_impressions where id=p_attempt for update;
 if i.provider_receipt is not null then
  if i.provider_receipt<>p_receipt then return false; end if;
  -- A repeated postback (Monetag retries, or impression then click) changes nothing but may mark the view paid.
  update vvr.rewarded_impressions set valued=coalesce(valued,false) or p_valued,
   price=coalesce(price,case when p_price>=0 and p_price<1000 then p_price end) where id=p_attempt;
  perform vvr.ad_try_complete(p_attempt);
  return true;
 end if;
 if not vvr.network_allowed(player,'rewarded_ads') or i.created_at<clock_timestamp()-interval '10 minutes' then return false; end if;
 begin
  update vvr.rewarded_impressions set provider_receipt=p_receipt,valued=p_valued,postback_at=clock_timestamp(),
   price=case when p_price>=0 and p_price<1000 then p_price end where id=p_attempt;
 exception when unique_violation then return false;
 end;
 perform vvr.ad_try_complete(p_attempt);
 return true;
end;
$$;

-- The former two-argument form (paid postbacks only) stays for compatibility.
create or replace function public.vvr_rewarded_ad_finish(p_attempt uuid,p_receipt text)
returns boolean language sql security definer set search_path=pg_catalog as $$
 select public.vvr_rewarded_ad_finish(p_attempt,p_receipt,true,null)
$$;

-- The game reports that the SDK finished showing this attempt. Statuses: given, waiting (no postback yet), limit,
-- expired, unknown. It never completes a view on its own.
create function public.vvr_rewarded_ad_done(p_player uuid,p_attempt uuid)
returns text language plpgsql security definer set search_path=pg_catalog as $$
declare i vvr.rewarded_impressions;
begin
 perform 1 from vvr.players where id=p_player for no key update;
 select * into i from vvr.rewarded_impressions where id=p_attempt and player_id=p_player for update;
 if not found then return 'unknown'; end if;
 if i.completed_on is not null then return 'given'; end if;
 if i.created_at<clock_timestamp()-interval '10 minutes' then return 'expired'; end if;
 if i.client_done_at is null then update vvr.rewarded_impressions set client_done_at=clock_timestamp() where id=p_attempt; end if;
 if vvr.ad_try_complete(p_attempt) then return 'given'; end if;
 if i.postback_at is null then return 'waiting'; end if;
 return 'limit';
end;
$$;

-- Starts a view. One attempt at a time per player: a new one is refused while another started in the last 60 seconds
-- is still unconfirmed, so two shows never share or race for one attempt id.
create function public.vvr_rewarded_ad_start(p_player uuid,p_place text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare attempt uuid;
begin
 if vvr.ad_place_limit(p_place)=0 then return '{"status":"unknown_place"}'; end if;
 perform 1 from vvr.players where id=p_player for no key update;
 if not found or not vvr.network_allowed(p_player,'rewarded_ads') then return '{"status":"off"}'; end if;
 if vvr.ad_views_today(p_player,p_place)>=vvr.ad_place_limit(p_place) then return '{"status":"limit"}'; end if;
 if exists(select from vvr.rewarded_impressions where player_id=p_player and completed_on is null and client_done_at is null
   and created_at>clock_timestamp()-interval '60 seconds') then return '{"status":"busy"}'; end if;
 insert into vvr.rewarded_impressions(player_id,place) values(p_player,p_place) returning id into attempt;
 return jsonb_build_object('status','ok','attempt',attempt);
end;
$$;

-- Paid and unpaid confirmed views apart, with the views rewarded and the estimated revenue Monetag reported.
create function public.vvr_ad_stats(p_days integer)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(r order by r->>'day' desc,r->>'place'),'[]'::jsonb) from (
  select jsonb_build_object('day',(created_at at time zone 'UTC')::date,'place',place,
   'attempts',count(*),'postbacks',count(postback_at),'valued',count(*) filter (where valued),
   'nonValued',count(*) filter (where valued=false),'sdkDone',count(client_done_at),
   'rewarded',count(completed_on),'rewardedValued',count(completed_on) filter (where valued),
   'rewardedNonValued',count(completed_on) filter (where valued=false),'revenue',coalesce(sum(price),0)) r
  from vvr.rewarded_impressions where created_at>=clock_timestamp()-make_interval(days=>greatest(1,least(p_days,90)))
  group by (created_at at time zone 'UTC')::date,place) x
$$;

revoke all on function vvr.ad_try_complete(uuid),public.vvr_rewarded_ad_finish(uuid,text,boolean,numeric),
 public.vvr_rewarded_ad_finish(uuid,text),public.vvr_rewarded_ad_done(uuid,uuid),public.vvr_rewarded_ad_start(uuid,text),
 public.vvr_ad_stats(integer) from public,anon,authenticated,service_role;
grant execute on function public.vvr_rewarded_ad_finish(uuid,text,boolean,numeric),public.vvr_rewarded_ad_finish(uuid,text),
 public.vvr_rewarded_ad_done(uuid,uuid),public.vvr_rewarded_ad_start(uuid,text),public.vvr_ad_stats(integer) to service_role;
notify pgrst,'reload schema';
