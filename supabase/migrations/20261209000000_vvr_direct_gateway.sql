-- Server load (Мастер-ТЗ №14): the busiest player requests go straight to the database instead of the vvr-community and
-- vvr-world-boss Edge Functions. Each Edge call counts against the monthly invocation quota (500 000 on the free plan);
-- a database RPC through the REST API does not. Measured 08.12: analytics, rewarded-ad receipts and world-boss polling were
-- about 68 % of all billed invocations.
--
-- Security is unchanged: the browser presents the same signed session token the Edge Function issues at login
-- (HMAC-SHA256 with VVR_SESSION_SECRET from Vault), and the database checks it itself. Without a valid, unexpired token
-- nothing runs. Only four read/report actions are open here; payments, rewards with Telegram, admin tools and logins stay
-- on the Edge Function. Gameplay, rewards and balances do not change: every action calls the same function as before.
--
-- Analytics aggregation: battles may arrive as one summary per mode («battles») instead of one row per fight, and a daily
-- rollup table keeps compact per-day totals. Raw events are NOT deleted; no deletion job is scheduled.

-- ── Session tokens checked in the database ───────────────────────────────────────────────────────────────────────────

/** base64url (no padding) → bytes. */
create function vvr.b64url_decode(p text) returns bytea language sql immutable strict set search_path=pg_catalog as $$
 select decode(translate(p,'-_','+/')||repeat('=',(4-length(p)%4)%4),'base64')
$$;

/**
 * The player of a session token issued by vvr-community (`issueVvrSession`), or null. Same rules as `readVvrSession`:
 * version 1, a player id, expiry in the future and at most 12 hours ahead, a valid signature.
 */
create function vvr.session_player(p_token text) returns uuid language plpgsql stable security definer
set search_path=pg_catalog as $$
declare
 parts text[];
 key text;
 signature text;
 claims jsonb;
 now_ms numeric:=floor(extract(epoch from clock_timestamp())*1000);
begin
 if p_token is null or length(p_token)>512 or p_token!~'^[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+$' then return null; end if;
 parts:=string_to_array(p_token,'.');
 key:=vvr.auth_secrets()->>'sessionKey';
 if key is null or length(key)<32 then return null; end if;
 signature:=translate(rtrim(encode(extensions.hmac(convert_to(parts[1],'UTF8'),convert_to(key,'UTF8'),'sha256'),'base64'),'='),'+/','-_');
 if signature<>parts[2] then return null; end if;
 begin
  claims:=convert_from(vvr.b64url_decode(parts[1]),'UTF8')::jsonb;
 exception when others then return null;
 end;
 if jsonb_typeof(claims)<>'object' or claims->'version'<>'1'::jsonb or jsonb_typeof(claims->'expires')<>'number'
  or coalesce(claims->>'player','')!~'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return null; end if;
 if (claims->>'expires')::numeric<=now_ms or (claims->>'expires')::numeric>now_ms+12*3600*1000 then return null; end if;
 return (claims->>'player')::uuid;
end;
$$;

-- ── The direct gateway ───────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Player requests that do not need the Edge Function. Errors carry PostgREST status codes (PT4xx → HTTP 4xx), so the
 * browser sees the same 400/401/403 it gets from the Edge Function today.
 *   track            {events:[…1..25]}                    → vvr_track
 *   rewarded_claims  {}                                    → receipts + places left today
 *   boss_state       {}                                    → ensure today's boss, then its state
 *   boss_attack      {requestId}                           → one hit (idempotent by requestId)
 *   boss_claim       {eventId, kind}                       → one letter (idempotent by event and kind)
 */
create function public.vvr_direct(p_token text,p_action text,p_body jsonb default '{}'::jsonb)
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
  else
   raise exception 'invalid_request' using errcode='PT400';
 end case;
end;
$$;

revoke all on function vvr.b64url_decode(text),vvr.session_player(text),public.vvr_direct(text,text,jsonb)
 from public,anon,authenticated,service_role;
-- The browser calls the gateway with the public anon key; the session token inside is what authorises the player.
grant execute on function public.vvr_direct(text,text,jsonb) to anon,authenticated,service_role;
grant execute on function vvr.session_player(text) to service_role;

-- ── Analytics: battle summaries ──────────────────────────────────────────────────────────────────────────────────────

alter table vvr.analytics_events drop constraint analytics_events_kind_check;
alter table vvr.analytics_events add constraint analytics_events_kind_check check (kind in
 ('enter','session','stage','battle','battles','purchase','error','shop_open','offer_view','checkout','realm_open','realm_run',
  'chapter_reward'));

/** vvr_track with «battles»: every other kind is filtered exactly as before. */
create or replace function public.vvr_track(p_player uuid,p_events jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare
 e jsonb;
 kind text;
 data jsonb;
 session uuid;
 ago bigint;
 budget int;
 stored int:=0;
 order_id uuid;
 outcome text;
 eid uuid;
 at_time timestamptz;
 created timestamptz;
begin
 if jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events) not between 1 and 25 then
  raise exception 'invalid_events' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('vvr.track:'||p_player::text,0));
 select p.created_at into created from vvr.players p where p.id=p_player;
 select 600-count(*) into budget from vvr.analytics_events
  where player_id=p_player and at>clock_timestamp()-interval '1 hour';
 for e in select value from jsonb_array_elements(p_events) loop
  exit when budget<=0;
  continue when jsonb_typeof(e) is distinct from 'object';
  kind:=e->>'kind';
  ago:=vvr.analytics_int(e->'ago',0,604800);
  begin session:=(e->>'session')::uuid; exception when others then session:=null; end;
  continue when session is null or ago is null;
  -- The client's own id of the event: the same event sent again (answer lost, app restarted) is stored once.
  begin eid:=(e->>'id')::uuid; exception when others then eid:=null; end;
  continue when eid is not null and exists(select from vvr.analytics_events a where a.player_id=p_player and a.event_id=eid);
  at_time:=clock_timestamp()-make_interval(secs=>ago);
  data:=case kind
   -- «first» is the server's own: the player's first accepted entry, within 24 hours of the account's creation.
   -- The client's guess is ignored (it could mark the first entry as used before the server had it).
   when 'enter' then jsonb_strip_nulls(jsonb_build_object('first',to_jsonb(created is not null and at_time<created+interval '24 hours'
      and not exists(select from vvr.analytics_events a where a.player_id=p_player and a.kind='enter')),
     'version',vvr.analytics_token(e->'version',24),'stage',vvr.analytics_int(e->'stage',1,100000),
     'source',vvr.analytics_token(e->'source',24)))
   when 'session' then jsonb_build_object('seconds',vvr.analytics_int(e->'seconds',0,86400))
   when 'stage' then jsonb_build_object('stage',vvr.analytics_int(e->'stage',1,100000),'level',vvr.analytics_int(e->'level',1,100000))
   when 'battle' then jsonb_build_object('mode',vvr.analytics_token(e->'mode',16),'win',case when jsonb_typeof(e->'win')='boolean' then e->'win' end,
     'seconds',vvr.analytics_int(e->'seconds',0,3600),'stage',vvr.analytics_int(e->'stage',1,100000))
   -- Fights summed by the client per mode (one row instead of one per fight); wins never exceed fights.
   when 'battles' then case when vvr.analytics_int(e->'wins',0,1000)<=vvr.analytics_int(e->'count',1,1000) then
     jsonb_build_object('mode',vvr.analytics_token(e->'mode',16),'count',vvr.analytics_int(e->'count',1,1000),
     'wins',vvr.analytics_int(e->'wins',0,1000),'seconds',vvr.analytics_int(e->'seconds',0,360000),
     'stage',vvr.analytics_int(e->'stage',1,100000)) end
   when 'purchase' then jsonb_build_object('sku',vvr.analytics_token(e->'sku',48),'currency',vvr.analytics_token(e->'currency',16),
     'price',vvr.analytics_int(e->'price',0,1000000000000))
   when 'error' then jsonb_strip_nulls(jsonb_build_object('code',vvr.analytics_token(e->'code',40),
     'message',case when jsonb_typeof(e->'message')='string' then left(regexp_replace(e->>'message','[0-9]{4,}','#','g'),120) end))
   -- Shop funnel: an opened Shop window and an offer seen on screen (the client sends a SKU once per app session).
   when 'shop_open' then jsonb_build_object('from',vvr.analytics_pick(e->'from',array['shop','chest']))
   when 'offer_view' then jsonb_build_object('sku',vvr.analytics_token(e->'sku',48),'from',vvr.analytics_pick(e->'from',array['shop','chest']))
   -- Telegram's invoice callback for one of the player's own orders; the order must exist and belong to the player.
   when 'checkout' then jsonb_build_object('sku',vvr.analytics_token(e->'sku',48),'order',vvr.analytics_token(e->'order',36),
     'result',vvr.analytics_pick(e->'result',array['paid','cancelled','failed','pending']))
   -- Царство тьмы: the floors screen opened (Chaosite band, floor, first clear), a run started or ended.
   when 'realm_open' then jsonb_build_object('band',vvr.analytics_pick(e->'band',array['0-4','5-24','25-99','100-999','1000+']),
     'floor',vvr.analytics_int(e->'floor',1,100000),'first',vvr.analytics_bool(e->'first'),'short',vvr.analytics_int(e->'short',0,1000))
   when 'realm_run' then case vvr.analytics_pick(e->'phase',array['start','finish'])
     when 'start' then jsonb_build_object('phase','start','floor',vvr.analytics_int(e->'floor',1,100000),'first',vvr.analytics_bool(e->'first'))
     when 'finish' then jsonb_build_object('phase','finish','floor',vvr.analytics_int(e->'floor',1,100000),'first',vvr.analytics_bool(e->'first'),
       'win',vvr.analytics_bool(e->'win'),'rooms',vvr.analytics_int(e->'rooms',0,6)) end
   -- A chapter reward after the save that granted it: mission, stage, first or repeat, gems given. Grants nothing.
   when 'chapter_reward' then jsonb_build_object('mission',vvr.analytics_int(e->'mission',1,100000),'stage',vvr.analytics_int(e->'stage',1,100000),
     'first',vvr.analytics_bool(e->'first'),'gems',vvr.analytics_int(e->'gems',0,1000000))
  end;
  -- Every field of the kind must survive its filter (error message is optional).
  continue when data is null or exists(select from jsonb_each(data) where value='null'::jsonb)
   or (kind='error' and data->>'code' is null);
  if kind='checkout' then
   order_id:=(data->>'order')::uuid; outcome:=data->>'result';
   continue when not exists(select from vvr.stars_orders o where o.id=order_id and o.player_id=p_player and o.sku=data->>'sku');
   continue when exists(select from vvr.analytics_events a where a.kind='checkout' and a.data->>'order'=order_id::text
    and a.data->>'result'=outcome);
  end if;
  insert into vvr.analytics_events(player_id,session_id,kind,at,data,event_id)
   values(p_player,session,kind,at_time,data,eid);
  stored:=stored+1;budget:=budget-1;
 end loop;
 return jsonb_build_object('stored',stored);
end;
$$;

/** The report counts fights from single rows and from summaries alike. */
create or replace function public.vvr_analytics_report_scoped(p_actor uuid,p_days int default 14,p_scope text default 'real')
returns jsonb language plpgsql stable security definer set search_path=pg_catalog
as $$
declare
 admin_role text:=vvr.require_admin(p_actor);
 since timestamptz:=clock_timestamp()-make_interval(days=>least(greatest(coalesce(p_days,14),1),90));
 result jsonb;
begin
 if coalesce(p_scope,'real') not in ('real','test','all') then raise exception 'invalid_scope' using errcode='22023'; end if;
 -- Real players by default: admins and accounts marked as test are counted apart; history is kept.
 with ev as (
  select e.* from vvr.analytics_events e
  where coalesce(p_scope,'real')='all' or (coalesce(p_scope,'real')='test')=vvr.is_test_player(e.player_id)
 ), firsts as (
  select distinct on (player_id) player_id,session_id,at as first_at,coalesce(data->>'source','direct') as source
  from ev where kind='enter' and (data->>'first')::boolean
  order by player_id,at
 ), cohort as (select * from firsts where first_at>=since),
 first_session as (
  select c.player_id,c.first_at,greatest(
   coalesce(extract(epoch from max(e.at)-min(e.at)),0),
   coalesce(max((e.data->>'seconds')::numeric) filter (where e.kind='session'),0)) as seconds
  -- A Mini App can stay open in the background for days: only the first two hours describe the first session.
  from cohort c join ev e on e.player_id=c.player_id and e.session_id=c.session_id
   and e.at<c.first_at+interval '2 hours'
  group by c.player_id,c.first_at
 ),
 -- New accounts come from vvr.players (the server's own record), not from a client flag. Only accounts created once
 -- entries were being collected are counted; nothing is filled in for accounts without events.
 coverage as (select min(at) as started from vvr.analytics_events where kind='enter'),
 accounts as (
  select p.id as player_id,p.created_at from vvr.players p,coverage v
  where p.created_at>=greatest(since,v.started)
   and (coalesce(p_scope,'real')='all' or (coalesce(p_scope,'real')='test')=vvr.is_test_player(p.id))
 ), entries as (
  select a.player_id,a.created_at,e.session_id,e.at,(e.data->>'first')::boolean as first
  from accounts a join ev e on e.player_id=a.player_id and e.kind='enter'
 ), opening as (select distinct on (player_id) player_id,session_id from entries order by player_id,at),
 account_returns as (
  select a.player_id,a.created_at,
   exists(select from entries x where x.player_id=a.player_id) as entered,
   exists(select from entries x where x.player_id=a.player_id and x.first) as first_entry,
   -- Calendar D1: any entry on the next UTC day after the account's creation day.
   exists(select from entries x where x.player_id=a.player_id
    and (x.at at time zone 'UTC')::date=(a.created_at at time zone 'UTC')::date+1) as d1_calendar,
   -- Return within 24 hours: an entry in another app session than the first one, before 24 hours have passed.
   exists(select from entries x join opening o on o.player_id=x.player_id where x.player_id=a.player_id
    and x.session_id<>o.session_id and x.at<a.created_at+interval '24 hours') as return_24h
  from accounts a
 ), returns as (
  select c.player_id,c.first_at,
   bool_or(e.at::date=c.first_at::date+1) as d1,bool_or(e.at::date=c.first_at::date+7) as d7
  from cohort c join ev e on e.player_id=c.player_id and e.kind='enter'
  group by c.player_id,c.first_at
 )
 select jsonb_build_object(
  'days',extract(day from clock_timestamp()-since)::int,
  'accounts',(select jsonb_build_object('coverageFrom',(select started from coverage),'created',count(*),
    'entered',count(*) filter (where entered),'firstEntry',count(*) filter (where first_entry)) from account_returns),
  'd1Calendar',(select jsonb_build_object('eligible',count(*),'returned',count(*) filter (where d1_calendar)) from account_returns
    where (created_at at time zone 'UTC')::date+1<(clock_timestamp() at time zone 'UTC')::date),
  'return24h',(select jsonb_build_object('eligible',count(*),'returned',count(*) filter (where return_24h)) from account_returns
    where created_at+interval '24 hours'<=clock_timestamp()),
  'newPlayers',(select count(*) from cohort),
  'funnel',(select jsonb_build_object('m5',count(*) filter (where seconds>=300),'m15',count(*) filter (where seconds>=900),
    'm30',count(*) filter (where seconds>=1800)) from first_session),
  'd1',(select jsonb_build_object('eligible',count(*),'returned',count(*) filter (where d1)) from returns
    where first_at::date+1<current_date),
  'd7',(select jsonb_build_object('eligible',count(*),'returned',count(*) filter (where d7)) from returns
    where first_at::date+7<current_date),
  -- New players by acquisition source: how many stayed 5 minutes and came back the next day.
  'sources',(select coalesce(jsonb_agg(jsonb_build_object('source',source,'players',n,'m5',m5,'d1Eligible',d1e,'d1',d1) order by n desc),'[]'::jsonb) from (
    select c.source,count(*) n,count(*) filter (where f.seconds>=300) m5,
     count(*) filter (where c.first_at::date+1<current_date) d1e,
     count(*) filter (where c.first_at::date+1<current_date and r.d1) d1
    from cohort c left join first_session f using (player_id) left join returns r using (player_id)
    group by 1 order by 2 desc limit 20) s),
  'activePlayers',(select count(distinct player_id) from ev where at>=since),
  'battles',(select coalesce(jsonb_object_agg(mode,jsonb_build_object('count',n,'wins',w)),'{}'::jsonb) from (
    select mode,sum(n)::bigint n,sum(w)::bigint w from (
     select data->>'mode' mode,1 n,case when (data->>'win')::boolean then 1 else 0 end w from ev where kind='battle' and at>=since
     union all
     select data->>'mode',(data->>'count')::int,(data->>'wins')::int from ev where kind='battles' and at>=since) x
    group by 1) b),
  'purchases',(select coalesce(jsonb_agg(jsonb_build_object('sku',sku,'currency',currency,'count',n,'total',total) order by n desc),'[]'::jsonb) from (
    select data->>'sku' sku,data->>'currency' currency,count(*) n,sum((data->>'price')::numeric) total
    from ev where kind='purchase' and at>=since group by 1,2 order by 3 desc limit 20) p),
  'scope',coalesce(p_scope,'real'),
  -- Rewarded ads: started views and provider-confirmed views in the period.
  'ads',(select jsonb_build_object('started',count(*),'confirmed',count(*) filter (where i.provider_receipt is not null),'players',count(distinct i.player_id))
    from vvr.rewarded_impressions i where i.created_at>=since and (coalesce(p_scope,'real')='all' or (coalesce(p_scope,'real')='test')=vvr.is_test_player(i.player_id))),
  'errors',(select coalesce(jsonb_agg(jsonb_build_object('code',code,'count',n,'players',players,'example',example) order by n desc),'[]'::jsonb) from (
    select data->>'code' code,count(*) n,count(distinct player_id) players,max(data->>'message') example
    from ev where kind='error' and at>=since group by 1 order by 2 desc limit 10) r)
 ) into result;
 return result;
end;
$$;

-- ── Analytics: daily rollup (raw events are kept) ────────────────────────────────────────────────────────────────────

/** One row per day, player, kind and mode: event rows, units (fights for battles, rows otherwise), wins, seconds. */
create table vvr.analytics_daily(
 day date not null,
 player_id uuid not null,
 kind text not null,
 mode text not null default '',
 events int not null,
 units bigint not null,
 wins bigint not null default 0,
 seconds bigint not null default 0,
 primary key(day,player_id,kind,mode)
);
alter table vvr.analytics_daily enable row level security;
revoke all on vvr.analytics_daily from public,anon,authenticated;

/** Rebuilds the totals of one UTC day from the raw events. Idempotent: running it again gives the same rows. */
create function vvr.analytics_rollup(p_day date) returns int language plpgsql security definer set search_path=pg_catalog as $$
declare n int;
begin
 delete from vvr.analytics_daily where day=p_day;
 insert into vvr.analytics_daily(day,player_id,kind,mode,events,units,wins,seconds)
 select p_day,player_id,kind,mode,count(*),sum(units),sum(wins),sum(seconds) from (
  select player_id,kind,
   case when kind in ('battle','battles') then coalesce(data->>'mode','') else '' end mode,
   case when kind='battles' then (data->>'count')::bigint else 1 end units,
   case when kind='battles' then (data->>'wins')::bigint when kind='battle' and (data->>'win')::boolean then 1 else 0 end wins,
   case when kind in ('battle','battles','session') then coalesce((data->>'seconds')::bigint,0) else 0 end seconds
  from vvr.analytics_events
  where at>=p_day::timestamp at time zone 'UTC' and at<(p_day+1)::timestamp at time zone 'UTC') e
 group by player_id,kind,mode;
 get diagnostics n=row_count;
 return n;
end;
$$;

/** Nightly: the last eight days (an event may be placed up to a week back). */
create function vvr.analytics_rollup_recent() returns int language sql security definer set search_path=pg_catalog as $$
 select coalesce(sum(vvr.analytics_rollup(d::date)),0)::int
 from generate_series((clock_timestamp() at time zone 'UTC')::date-8,(clock_timestamp() at time zone 'UTC')::date-1,interval '1 day') d
$$;
revoke all on function vvr.analytics_rollup(date),vvr.analytics_rollup_recent() from public,anon,authenticated,service_role;

-- Everything collected so far.
select vvr.analytics_rollup(d::date) from generate_series(
 coalesce((select (min(at) at time zone 'UTC')::date from vvr.analytics_events),(clock_timestamp() at time zone 'UTC')::date),
 (clock_timestamp() at time zone 'UTC')::date-1,interval '1 day') d;

-- pg_cron is installed on the W066 project; a database without it (tests) simply has no schedule.
do $$
begin
 if exists(select from pg_extension where extname='pg_cron') then
  perform cron.schedule('vvr-analytics-rollup','17 0 * * *','select vvr.analytics_rollup_recent()');
 end if;
end$$;

notify pgrst,'reload schema';
