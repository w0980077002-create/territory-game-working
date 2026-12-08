-- Rewarded ads: revenue and completion accounting (Мастер-ТЗ №14, P1). Nothing is granted or taken by this migration:
-- rewards still need the network postback AND the game's finished report, exactly as before.
--
-- 1. The game reports how each show ended on the device (finished, closed/not shown, no answer, finished late, SDK
--    error). Five provider-confirmed views without a reward (01–07.12) could not be explained because this was missing.
-- 2. One owner/admin report for day, week and month: attempts, confirmations, paid shows, rewards, viewers, revenue and
--    the device outcomes. Revenue is null — «no data» — while the network sends no price; never a made-up zero.

alter table vvr.rewarded_impressions
 add column client_outcome text check (client_outcome in ('done','not_shown','stalled','late_done','sdk_error')),
 add column client_outcome_at timestamptz,
 add column client_seconds int check (client_seconds between 0 and 3600);

/**
 * How the show ended on the player's device, for the player's own attempt of the last day. The first answer stays;
 * only «finished late» may follow «no answer». Returns 'ok' or 'ignored'.
 */
create function public.vvr_rewarded_ad_outcome(p_player uuid,p_attempt uuid,p_outcome text,p_seconds int)
returns text language plpgsql security definer set search_path=pg_catalog as $$
begin
 if p_outcome is null or p_outcome not in ('done','not_shown','stalled','late_done','sdk_error') then
  raise exception 'invalid_outcome' using errcode='22023';
 end if;
 update vvr.rewarded_impressions set client_outcome=p_outcome,client_outcome_at=clock_timestamp(),
  client_seconds=least(greatest(coalesce(p_seconds,0),0),3600)
 where id=p_attempt and player_id=p_player and created_at>clock_timestamp()-interval '1 day'
  and (client_outcome is null or (client_outcome='stalled' and p_outcome='late_done'));
 return case when found then 'ok' else 'ignored' end;
end;
$$;

/** Day / week / month totals for the admin panel. Real players by default; test accounts apart. */
create function public.vvr_ad_report(p_actor uuid,p_scope text default 'real')
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare result jsonb;
begin
 perform vvr.require_admin(p_actor);
 if coalesce(p_scope,'real') not in ('real','test','all') then raise exception 'invalid_scope' using errcode='22023'; end if;
 with i as (
  select * from vvr.rewarded_impressions r
  where r.created_at>=clock_timestamp()-interval '30 days'
   and (coalesce(p_scope,'real')='all' or (coalesce(p_scope,'real')='test')=vvr.is_test_player(r.player_id))
 ), periods(name,days) as (values ('day',1),('week',7),('month',30))
 select jsonb_build_object(
  'scope',coalesce(p_scope,'real'),
  'periods',(select jsonb_object_agg(p.name,(
    select jsonb_build_object(
     'attempts',count(*),'postbacks',count(i.postback_at),'valued',count(*) filter (where i.valued),
     'nonValued',count(*) filter (where i.valued=false),'gameDone',count(i.client_done_at),'rewarded',count(i.completed_on),
     'viewers',count(distinct i.player_id) filter (where i.completed_on is not null),'players',count(distinct i.player_id),
     'priced',count(i.price),
     -- No price from the network → null («нет данных»), not 0.
     'revenue',case when count(i.price)>0 then round(sum(i.price),6) end,
     'outcomes',jsonb_build_object('done',count(*) filter (where i.client_outcome='done'),
      'notShown',count(*) filter (where i.client_outcome='not_shown'),'stalled',count(*) filter (where i.client_outcome='stalled'),
      'lateDone',count(*) filter (where i.client_outcome='late_done'),'sdkError',count(*) filter (where i.client_outcome='sdk_error'),
      'unknown',count(*) filter (where i.client_outcome is null)),
     'confirmedNotRewarded',count(*) filter (where i.postback_at is not null and i.completed_on is null
      and i.created_at<clock_timestamp()-interval '10 minutes'))
    from i where i.created_at>=clock_timestamp()-make_interval(days=>p.days))) from periods p),
  'places',(select coalesce(jsonb_agg(jsonb_build_object('place',place,'attempts',n,'rewarded',r,'priced',pr,
     'revenue',case when pr>0 then rev end) order by n desc),'[]'::jsonb) from (
    select place,count(*) n,count(completed_on) r,count(price) pr,round(sum(price),6) rev from i group by place) x)
 ) into result;
 return result;
end;
$$;

revoke all on function public.vvr_rewarded_ad_outcome(uuid,uuid,text,int),public.vvr_ad_report(uuid,text)
 from public,anon,authenticated,service_role;
grant execute on function public.vvr_rewarded_ad_outcome(uuid,uuid,text,int),public.vvr_ad_report(uuid,text) to service_role;

/** The gateway also takes the device's ad outcome (no Edge invocation per show). */
create or replace function public.vvr_direct(p_token text,p_action text,p_body jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
 player uuid:=vvr.session_player(p_token);
 telegram text;
 name text;
 body jsonb:=coalesce(p_body,'{}'::jsonb);
 keys int;
 uuid_re constant text:='^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
begin
 if player is null then raise exception 'session_required' using errcode='PT401'; end if;
 if jsonb_typeof(body)<>'object' then raise exception 'invalid_request' using errcode='PT400'; end if;
 keys:=(select count(*) from jsonb_object_keys(body));
 case p_action
  when 'track' then
   if keys<>1 or jsonb_typeof(body->'events')<>'array' or jsonb_array_length(body->'events') not between 1 and 25 then
    raise exception 'invalid_request' using errcode='PT400';
   end if;
   return public.vvr_track(player,body->'events');
  when 'rewarded_claims' then
   if keys<>0 then raise exception 'invalid_request' using errcode='PT400'; end if;
   return jsonb_build_object('status','ok','receipts',public.vvr_rewarded_ad_receipts(player),'left',public.vvr_rewarded_ad_left(player));
  when 'boss_state','boss_attack','boss_claim' then
   select p.telegram_id,p.display_name into telegram,name from vvr.players p where p.id=player;
   if telegram is null then raise exception 'session_required' using errcode='PT401'; end if;
   -- The same switch the Edge Function checks: the world_boss feature and the player's network sanctions.
   if public.vvr_network_policy('world_boss',player) is distinct from true then
    raise exception 'world_boss_unavailable' using errcode='PT403';
   end if;
   begin
   if p_action='boss_state' then
    if keys<>0 then raise exception 'invalid_request' using errcode='PT400'; end if;
    begin perform public.vvr_world_boss_ensure(); exception when others then null; end;
    return public.vvr_world_boss_state(telegram);
   elsif p_action='boss_attack' then
    if keys<>1 or coalesce(body->>'requestId','')!~uuid_re then raise exception 'invalid_request' using errcode='PT400'; end if;
    return public.vvr_world_boss_attack(telegram,coalesce(nullif(name,''),'Северный страж'),(body->>'requestId')::uuid);
   else
    if keys<>2 or coalesce(body->>'eventId','')!~uuid_re or coalesce(body->>'kind','') not in ('participation','rank','last_hit') then
     raise exception 'invalid_request' using errcode='PT400';
    end if;
    return public.vvr_world_boss_claim(telegram,(body->>'eventId')::uuid,body->>'kind');
   end if;
   exception when others then
    -- Like the Edge Function: a known game error (cooldown, daily limit…) reaches the player as 409 with its code.
    if sqlstate like 'PT%' then raise; end if;
    if substring(sqlerrm from 'world_boss_[a-z_]+') is not null then
     raise exception '%',substring(sqlerrm from 'world_boss_[a-z_]+') using errcode='PT409';
    end if;
    raise;
   end;
  when 'ad_outcome' then
   -- How a rewarded show ended on the device: bookkeeping only, it grants nothing.
   if keys<>3 or coalesce(body->>'attempt','')!~uuid_re or jsonb_typeof(body->'seconds')<>'number'
    or coalesce(body->>'outcome','') not in ('done','not_shown','stalled','late_done','sdk_error') then
    raise exception 'invalid_request' using errcode='PT400';
   end if;
   return to_jsonb(public.vvr_rewarded_ad_outcome(player,(body->>'attempt')::uuid,body->>'outcome',
    least(greatest(floor((body->>'seconds')::numeric),0),3600)::int));
  else
   raise exception 'invalid_request' using errcode='PT400';
 end case;
end;
$$;

notify pgrst,'reload schema';
