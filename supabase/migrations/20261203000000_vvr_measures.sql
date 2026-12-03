-- Measurements of #81: the Shop funnel, Царство тьмы and chapter rewards. Additive: no prices, drops, bundles,
-- rewards or saves change. Six new analytics kinds pass the same filters as the old ones (numbers, booleans and short
-- tokens only: no names, Telegram ids, saves or payment data). The paid part of the funnel is read from the existing
-- records (stars_orders, shop_deliveries, admin_mail_recipients); the client's invoice callback is stored as what it
-- is — the client's view of an order — and is never counted as a payment.
-- The bundle availability check also says which 30-day paid limit holds an offer: seals, shards or both.

alter table vvr.analytics_events drop constraint analytics_events_kind_check;
alter table vvr.analytics_events add constraint analytics_events_kind_check check (kind in
 ('enter','session','stage','battle','purchase','error','shop_open','offer_view','checkout','realm_open','realm_run','chapter_reward'));
-- One stored callback per order and outcome: a repeated callback or a second report of the same order adds nothing.
create unique index analytics_checkout_once on vvr.analytics_events((data->>'order'),(data->>'result')) where kind='checkout';

create function vvr.analytics_bool(p_value jsonb)
returns jsonb language sql immutable set search_path=pg_catalog
as $$ select case when jsonb_typeof(p_value)='boolean' then p_value end $$;
create function vvr.analytics_pick(p_value jsonb,p_allowed text[])
returns text language sql immutable set search_path=pg_catalog
as $$ select case when jsonb_typeof(p_value)='string' and (p_value#>>'{}')=any(p_allowed) then p_value#>>'{}' end $$;

/** vvr_track with the measurement kinds. The previous kinds are filtered exactly as before. */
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
begin
 if jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events) not between 1 and 25 then
  raise exception 'invalid_events' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('vvr.track:'||p_player::text,0));
 select 600-count(*) into budget from vvr.analytics_events
  where player_id=p_player and at>clock_timestamp()-interval '1 hour';
 for e in select value from jsonb_array_elements(p_events) loop
  exit when budget<=0;
  continue when jsonb_typeof(e) is distinct from 'object';
  kind:=e->>'kind';
  ago:=vvr.analytics_int(e->'ago',0,604800);
  begin session:=(e->>'session')::uuid; exception when others then session:=null; end;
  continue when session is null or ago is null;
  data:=case kind
   when 'enter' then jsonb_strip_nulls(jsonb_build_object('first',case when jsonb_typeof(e->'first')='boolean' then e->'first' end,
     'version',vvr.analytics_token(e->'version',24),'stage',vvr.analytics_int(e->'stage',1,100000),
     'source',vvr.analytics_token(e->'source',24)))
   when 'session' then jsonb_build_object('seconds',vvr.analytics_int(e->'seconds',0,86400))
   when 'stage' then jsonb_build_object('stage',vvr.analytics_int(e->'stage',1,100000),'level',vvr.analytics_int(e->'level',1,100000))
   when 'battle' then jsonb_build_object('mode',vvr.analytics_token(e->'mode',16),'win',case when jsonb_typeof(e->'win')='boolean' then e->'win' end,
     'seconds',vvr.analytics_int(e->'seconds',0,3600),'stage',vvr.analytics_int(e->'stage',1,100000))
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
   or (kind='error' and data->>'code' is null) or (kind='enter' and data->>'first' is null);
  if kind='checkout' then
   order_id:=(data->>'order')::uuid; outcome:=data->>'result';
   continue when not exists(select from vvr.stars_orders o where o.id=order_id and o.player_id=p_player and o.sku=data->>'sku');
   continue when exists(select from vvr.analytics_events a where a.kind='checkout' and a.data->>'order'=order_id::text
    and a.data->>'result'=outcome);
  end if;
  insert into vvr.analytics_events(player_id,session_id,kind,at,data)
   values(p_player,session,kind,clock_timestamp()-make_interval(secs=>ago),data);
  stored:=stored+1;budget:=budget-1;
 end loop;
 return jsonb_build_object('stored',stored);
end;
$$;

/** Which paid 30-day limit an offer would cross now: 'seals', 'shards', 'both' or null (same counting as shop_cap_until). */
create function vvr.shop_cap_kind(p_player uuid,p_sku text,p_exclude uuid default null)
returns text language plpgsql stable set search_path=pg_catalog as $$
declare need record;s integer;h integer;
begin
 select * into need from vvr.shop_sku_budget(p_sku);
 select coalesce(sum(b.seals),0),coalesce(sum(b.shards),0) into s,h
  from vvr.shop_counted(p_player,p_exclude) c cross join lateral vvr.shop_sku_budget(c.sku) b where c.at>clock_timestamp()-interval '30 days';
 return case when need.seals>0 and s+need.seals>200 and need.shards>0 and h+need.shards>800 then 'both'
  when need.seals>0 and s+need.seals>200 then 'seals' when need.shards>0 and h+need.shards>800 then 'shards' end;
end;
$$;

/** The bundle check of Shop 2.0, unchanged except that a 'cap' answer also names the limit ('cap': seals|shards|both). */
create or replace function vvr.shop_offer_check(p_player uuid,p_sku text,p_exclude uuid default null)
returns jsonb language plpgsql stable set search_path=pg_catalog as $$
declare b vvr.shop_bundles;utc timestamp:=clock_timestamp() at time zone 'UTC';day0 timestamptz;stage integer;
 last_at timestamptz;from_at timestamptz;next_at timestamptz;cap timestamptz;
begin
 select * into b from vvr.shop_bundles where sku=p_sku;
 if not found then return '{"available":false,"reason":"unknown"}'; end if;
 day0:=date_trunc('day',utc) at time zone 'UTC';
 if b.weekday is not null and b.weekday<>extract(isodow from utc) then return '{"available":false,"reason":"not_today"}'; end if;
 if b.cadence='carnival' and extract(day from utc)>7 then return '{"available":false,"reason":"carnival_closed"}'; end if;
 stage:=vvr.player_stage(p_player);
 if b.min_stage is not null and stage<b.min_stage then return jsonb_build_object('available',false,'reason','stage','stage',b.min_stage); end if;
 if b.max_stage is not null and stage>=b.max_stage then return '{"available":false,"reason":"stage_passed"}'; end if;
 from_at:=case b.cadence when 'day' then day0 when 'week' then date_trunc('week',utc) at time zone 'UTC'
  when 'days14' then clock_timestamp()-interval '14 days' when 'days30' then clock_timestamp()-interval '30 days'
  when 'carnival' then date_trunc('month',utc) at time zone 'UTC' else '-infinity'::timestamptz end;
 select max(c.at) into last_at from vvr.shop_counted(p_player,p_exclude) c where c.sku=p_sku and c.at>=from_at;
 if last_at is not null then
  if b.cadence='account' then return '{"available":false,"reason":"owned"}'; end if;
  next_at:=case b.cadence when 'day' then day0+interval '1 day' when 'week' then from_at+interval '7 days'
   when 'days14' then last_at+interval '14 days' when 'days30' then last_at+interval '30 days'
   else (date_trunc('month',utc)+interval '1 month') at time zone 'UTC' end;
  return jsonb_build_object('available',false,'reason','limit','availableAt',next_at);
 end if;
 if exists(select from vvr.shop_counted(p_player,p_exclude) c where c.sku=any(b.conflicts) and c.at>=day0) then
  return jsonb_build_object('available',false,'reason','conflict','availableAt',day0+interval '1 day');
 end if;
 cap:=vvr.shop_cap_until(p_player,p_sku,p_exclude);
 if cap is not null then return jsonb_build_object('available',false,'reason','cap','availableAt',cap,
  'cap',coalesce(vvr.shop_cap_kind(p_player,p_sku,p_exclude),'seals')); end if;
 return '{"available":true}';
end;
$$;

/** Measurement report for the admin panel (real players by default). Stars, in-game gold and paid gems stay apart:
 * the Stars funnel per SKU links its stages by order id (order → client callback → paid → letter → claimed or refunded);
 * gold and gem purchases are listed by currency from the game's own purchase events. */
create function public.vvr_measures_report(p_actor uuid,p_days int default 14,p_scope text default 'real')
returns jsonb language plpgsql stable security definer set search_path=pg_catalog
as $$
declare
 admin_role text:=vvr.require_admin(p_actor);
 since timestamptz:=clock_timestamp()-make_interval(days=>least(greatest(coalesce(p_days,14),1),90));
 scope text:=coalesce(p_scope,'real');
 result jsonb;
begin
 if scope not in ('real','test','all') then raise exception 'invalid_scope' using errcode='22023'; end if;
 with ev as (
  select e.* from vvr.analytics_events e
  where e.at>=since and (scope='all' or (scope='test')=vvr.is_test_player(e.player_id))
 ), orders as (
  select o.id,o.player_id,o.sku,o.stars,o.status,o.paid_at,o.created_at
  from vvr.stars_orders o join vvr.stars_offers f on f.sku=o.sku
  where o.created_at>=since and f.kind<>'test' and (scope='all' or (scope='test')=vvr.is_test_player(o.player_id))
 ), steps as (
  select o.*,
   (select array_agg(distinct c.data->>'result') from ev c where c.kind='checkout' and c.data->>'order'=o.id::text) as callbacks,
   d.mail_id,
   (select r.claimed_at from vvr.admin_mail_recipients r where r.mail_id=d.mail_id and r.player_id=o.player_id) as claimed_at
  from orders o left join vvr.shop_deliveries d on d.order_id=o.id
 ), views as (
  select data->>'sku' sku,count(distinct session_id) n from ev where kind='offer_view' group by 1
 ), funnel as (
  select sku,count(*) invoices,
   count(*) filter (where 'paid'=any(callbacks)) client_paid,
   count(*) filter (where 'cancelled'=any(callbacks)) client_cancelled,
   count(*) filter (where 'failed'=any(callbacks)) client_failed,
   count(*) filter (where paid_at is not null) paid,
   count(*) filter (where mail_id is not null) mailed,
   count(*) filter (where claimed_at is not null) claimed,
   count(*) filter (where status in ('refunding','refunded')) refunded,
   coalesce(sum(stars) filter (where paid_at is not null and status='paid'),0) stars
  from steps group by sku
 )
 select jsonb_build_object(
  'days',extract(day from clock_timestamp()-since)::int,
  'scope',scope,
  'shop',jsonb_build_object(
   'opens',(select jsonb_build_object('shop',count(*) filter (where data->>'from'='shop'),'chest',count(*) filter (where data->>'from'='chest'),
     'sessions',count(distinct session_id),'players',count(distinct player_id)) from ev where kind='shop_open'),
   'stars',(select coalesce(jsonb_agg(jsonb_build_object('sku',k.sku,'views',coalesce(v.n,0),'invoices',coalesce(f.invoices,0),
      'clientPaid',coalesce(f.client_paid,0),'clientCancelled',coalesce(f.client_cancelled,0),'clientFailed',coalesce(f.client_failed,0),
      'paid',coalesce(f.paid,0),'mailed',coalesce(f.mailed,0),'claimed',coalesce(f.claimed,0),'refunded',coalesce(f.refunded,0),
      'stars',coalesce(f.stars,0)) order by coalesce(f.paid,0) desc,coalesce(v.n,0) desc,k.sku),'[]'::jsonb)
     from (select sku from views union select sku from funnel) k left join views v using (sku) left join funnel f using (sku)),
   'game',(select coalesce(jsonb_agg(jsonb_build_object('currency',currency,'count',n,'total',total) order by currency),'[]'::jsonb) from (
     select data->>'currency' currency,count(*) n,sum((data->>'price')::numeric) total from ev
     where kind='purchase' and data->>'currency'<>'stars' group by 1) g)),
  'realm',jsonb_build_object(
   'opens',(select coalesce(jsonb_object_agg(band,jsonb_build_object('players',players,'first',firsts)),'{}'::jsonb) from (
     select data->>'band' band,count(distinct player_id) players,count(*) filter (where (data->>'first')::boolean) firsts
     from ev where kind='realm_open' group by 1) b),
   'starts',(select count(*) from ev where kind='realm_run' and data->>'phase'='start'),
   'startsFirst',(select count(*) from ev where kind='realm_run' and data->>'phase'='start' and (data->>'first')::boolean),
   'finishes',(select count(*) from ev where kind='realm_run' and data->>'phase'='finish'),
   'wins',(select count(*) from ev where kind='realm_run' and data->>'phase'='finish' and (data->>'win')::boolean)),
  'chapter',(select jsonb_build_object('claims',count(*),'first',count(*) filter (where (data->>'first')::boolean),
    'repeat',count(*) filter (where not (data->>'first')::boolean),'gems',coalesce(sum((data->>'gems')::bigint),0),'players',count(distinct player_id))
    from ev where kind='chapter_reward')
 ) into result;
 return result;
end;
$$;

revoke all on function vvr.analytics_bool(jsonb),vvr.analytics_pick(jsonb,text[]),vvr.shop_cap_kind(uuid,text,uuid)
 from public,anon,authenticated,service_role;
revoke all on function public.vvr_measures_report(uuid,int,text) from public,anon,authenticated,service_role;
grant execute on function public.vvr_measures_report(uuid,int,text) to service_role;
notify pgrst,'reload schema';
