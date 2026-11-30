-- Shop 2.0 (approved version 3, docs/economy/shop-2.0-proposal.md). Bundles reuse the existing Stars order path
-- (stars_orders + assortment_orders, the signed pre-checkout check, the paid webhook and refunds) and are delivered
-- as an ordinary letter in the existing administration mail, claimed once and applied to the save with its receipt.
-- Additive: two new tables and helper functions; compatible new versions of the gift whitelist, the assortment order,
-- pre-checkout, state and checkout guard, and a refund guard that refuses an owner refund after the gift was claimed.
-- Sales stay closed: every bundle is an inactive stars_offers row behind the existing stars_assortment/stars_shop flags.

create table vvr.shop_bundles (
 sku text primary key references vvr.stars_offers(sku),
 tab text not null check (tab in ('special','sets','premium','carnival')),
 cadence text not null check (cadence in ('day','week','days14','days30','account','carnival')),
 weekday smallint check (weekday between 1 and 7),
 conflicts text[] not null default '{}',
 min_stage integer,
 max_stage integer,
 vip_days integer not null default 0 check (vip_days>=0),
 cosmetics text[] not null default '{}',
 fund smallint check (fund between 1 and 3),
 seals integer not null default 0 check (seals>=0),
 shards integer not null default 0 check (shards>=0),
 gift jsonb not null
);
create table vvr.shop_deliveries (
 order_id uuid primary key references vvr.stars_orders(id),
 mail_id uuid not null references vvr.admin_mail(id)
);
alter table vvr.shop_bundles enable row level security;
alter table vvr.shop_deliveries enable row level security;
revoke all on vvr.shop_bundles,vvr.shop_deliveries from public,anon,authenticated,service_role;

insert into vvr.stars_offers(sku,kind,title,stars,gems,sort,active) values
 ('bundle-d1-s','gems','Утренний дар · Кузница',50,0,100,false),
 ('bundle-d1-m','gems','Дар воителя · Кузница',100,0,101,false),
 ('bundle-d1-l','gems','Дар ярла · Кузница',150,0,102,false),
 ('bundle-d1-set','gems','Комплект дня · Кузница',300,0,103,false),
 ('bundle-d2-s','gems','Утренний дар · Спутники',50,0,104,false),
 ('bundle-d2-m','gems','Дар воителя · Спутники',100,0,105,false),
 ('bundle-d2-l','gems','Дар ярла · Спутники',150,0,106,false),
 ('bundle-d2-set','gems','Комплект дня · Спутники',300,0,107,false),
 ('bundle-d3-s','gems','Утренний дар · Реликвии',50,0,108,false),
 ('bundle-d3-m','gems','Дар воителя · Реликвии',100,0,109,false),
 ('bundle-d3-l','gems','Дар ярла · Реликвии',150,0,110,false),
 ('bundle-d3-set','gems','Комплект дня · Реликвии',300,0,111,false),
 ('bundle-d4-s','gems','Утренний дар · Походы',50,0,112,false),
 ('bundle-d4-m','gems','Дар воителя · Походы',100,0,113,false),
 ('bundle-d4-l','gems','Дар ярла · Походы',150,0,114,false),
 ('bundle-d4-set','gems','Комплект дня · Походы',300,0,115,false),
 ('bundle-d5-s','gems','Утренний дар · Руны и крылья',50,0,116,false),
 ('bundle-d5-m','gems','Дар воителя · Руны и крылья',100,0,117,false),
 ('bundle-d5-l','gems','Дар ярла · Руны и крылья',150,0,118,false),
 ('bundle-d5-set','gems','Комплект дня · Руны и крылья',300,0,119,false),
 ('bundle-d6-s','gems','Утренний дар · Тьма',50,0,120,false),
 ('bundle-d6-m','gems','Дар воителя · Тьма',100,0,121,false),
 ('bundle-d6-l','gems','Дар ярла · Тьма',150,0,122,false),
 ('bundle-d6-set','gems','Комплект дня · Тьма',300,0,123,false),
 ('bundle-d7-s','gems','Утренний дар · Сборный',50,0,124,false),
 ('bundle-d7-m','gems','Дар воителя · Сборный',100,0,125,false),
 ('bundle-d7-l','gems','Дар ярла · Сборный',150,0,126,false),
 ('bundle-d7-set','gems','Комплект дня · Сборный',300,0,127,false),
 ('bundle-starter','gems','Знамя новобранца',250,0,128,false),
 ('bundle-fund-1','gems','Фонд I «Путь дружинника»',500,0,129,false),
 ('bundle-fund-2','gems','Фонд II «Путь ярла»',500,0,130,false),
 ('bundle-fund-3','gems','Фонд III «Путь конунга»',500,0,131,false),
 ('bundle-w-forge','gems','Сундук кузнеца',250,0,132,false),
 ('bundle-w-summon','gems','Сундук призывателя',500,0,133,false),
 ('bundle-w-relic','gems','Сундук хранителя реликвий',500,0,134,false),
 ('bundle-w-treasury','gems','Казна дружины',1000,0,135,false),
 ('bundle-m-jarl','gems','Сокровищница ярла',2500,0,136,false),
 ('bundle-p-ladya','gems','Ладья трофеев',1500,0,137,false),
 ('bundle-p-konung','gems','Сокровища конунга',3000,0,138,false),
 ('bundle-p-odin','gems','Наследие Одина',5000,0,139,false),
 ('bundle-c-cup','gems','Карнавальный кубок',100,0,140,false),
 ('bundle-c-skald','gems','Ларец скальда',250,0,141,false),
 ('bundle-c-feast','gems','Сундук пира',600,0,142,false),
 ('bundle-c-treasury','gems','Праздничная казна',750,0,143,false),
 ('bundle-c-valhalla','gems','Сокровищница Вальхаллы',3000,0,144,false);
insert into vvr.shop_bundles(sku,tab,cadence,weekday,conflicts,min_stage,max_stage,vip_days,cosmetics,fund,seals,shards,gift) values
 ('bundle-d1-s','special','day',1,array['bundle-d1-set']::text[],null,null,0,'{}'::text[],null,0,0,'{"gems":60,"gold":1000,"res":{"ess":20},"regionMats":45}'::jsonb),
 ('bundle-d1-m','special','day',1,array['bundle-d1-set']::text[],null,null,0,'{}'::text[],null,0,0,'{"gems":120,"gold":3000,"chaosite":15,"res":{"ess":40},"regionMats":90}'::jsonb),
 ('bundle-d1-l','special','day',1,array['bundle-d1-set']::text[],null,null,0,'{}'::text[],null,0,0,'{"gems":200,"gold":5000,"chaosite":30,"res":{"ess":70},"regionMats":150}'::jsonb),
 ('bundle-d1-set','special','day',1,array['bundle-d1-s','bundle-d1-m','bundle-d1-l']::text[],null,null,0,'{}'::text[],null,0,0,'{"gems":530,"gold":9000,"chaosite":45,"res":{"ess":130},"regionMats":285}'::jsonb),
 ('bundle-d2-s','special','day',2,array['bundle-d2-set']::text[],null,null,0,'{}'::text[],null,5,0,'{"gems":60,"res":{"seal":5},"solo":{"soul":20,"awakeShard":40}}'::jsonb),
 ('bundle-d2-m','special','day',2,array['bundle-d2-set']::text[],null,null,0,'{}'::text[],null,10,0,'{"gems":120,"res":{"seal":10},"solo":{"soul":80,"awakeShard":60}}'::jsonb),
 ('bundle-d2-l','special','day',2,array['bundle-d2-set']::text[],null,null,0,'{}'::text[],null,18,0,'{"gems":200,"res":{"seal":18,"ess":30},"solo":{"soul":80,"awakeShard":100}}'::jsonb),
 ('bundle-d2-set','special','day',2,array['bundle-d2-s','bundle-d2-m','bundle-d2-l']::text[],null,null,0,'{}'::text[],null,33,0,'{"gems":530,"res":{"seal":33,"ess":30},"solo":{"soul":180,"awakeShard":200}}'::jsonb),
 ('bundle-d3-s','special','day',3,array['bundle-d3-set']::text[],null,null,0,'{}'::text[],null,0,18,'{"gems":60,"res":{"shard":18,"ess":16}}'::jsonb),
 ('bundle-d3-m','special','day',3,array['bundle-d3-set']::text[],null,null,0,'{}'::text[],null,0,40,'{"gems":120,"chaosite":40,"res":{"shard":40,"ess":30}}'::jsonb),
 ('bundle-d3-l','special','day',3,array['bundle-d3-set']::text[],null,null,0,'{}'::text[],null,0,70,'{"gems":200,"chaosite":30,"res":{"shard":70,"ess":60}}'::jsonb),
 ('bundle-d3-set','special','day',3,array['bundle-d3-s','bundle-d3-m','bundle-d3-l']::text[],null,null,0,'{}'::text[],null,0,128,'{"gems":530,"chaosite":70,"res":{"shard":128,"ess":106}}'::jsonb),
 ('bundle-d4-s','special','day',4,array['bundle-d4-set']::text[],null,null,0,'{}'::text[],null,0,0,'{"gems":60,"horn":40,"chaosite":60,"res":{"ess":20}}'::jsonb),
 ('bundle-d4-m','special','day',4,array['bundle-d4-set']::text[],null,null,0,'{}'::text[],null,0,0,'{"gems":120,"gold":2500,"horn":50,"chaosite":120,"res":{"ess":40},"solo":{"awakeShard":50}}'::jsonb),
 ('bundle-d4-l','special','day',4,array['bundle-d4-set']::text[],null,null,0,'{}'::text[],null,0,0,'{"gems":200,"gold":2500,"horn":50,"chaosite":250,"res":{"ess":80},"solo":{"awakeShard":60}}'::jsonb),
 ('bundle-d4-set','special','day',4,array['bundle-d4-s','bundle-d4-m','bundle-d4-l']::text[],null,null,0,'{}'::text[],null,0,0,'{"gems":530,"gold":5000,"horn":140,"chaosite":430,"res":{"ess":140},"solo":{"awakeShard":110}}'::jsonb),
 ('bundle-d5-s','special','day',5,array['bundle-d5-set']::text[],null,null,0,'{}'::text[],null,0,0,'{"gems":60,"solo":{"awakeShard":20,"scroll":200,"wing":50}}'::jsonb),
 ('bundle-d5-m','special','day',5,array['bundle-d5-set']::text[],null,null,0,'{}'::text[],null,0,0,'{"gems":120,"gold":2000,"solo":{"awakeShard":50,"scroll":400,"wing":120}}'::jsonb),
 ('bundle-d5-l','special','day',5,array['bundle-d5-set']::text[],null,null,0,'{}'::text[],null,0,0,'{"gems":200,"solo":{"awakeShard":100,"scroll":700,"wing":220}}'::jsonb),
 ('bundle-d5-set','special','day',5,array['bundle-d5-s','bundle-d5-m','bundle-d5-l']::text[],null,null,0,'{}'::text[],null,0,0,'{"gems":530,"gold":2000,"solo":{"awakeShard":170,"scroll":1300,"wing":390}}'::jsonb),
 ('bundle-d6-s','special','day',6,array['bundle-d6-set']::text[],null,null,0,'{}'::text[],null,0,0,'{"gems":60,"chaosite":20,"res":{"ess":60}}'::jsonb),
 ('bundle-d6-m','special','day',6,array['bundle-d6-set']::text[],null,null,0,'{}'::text[],null,0,4,'{"gems":120,"chaosite":40,"res":{"shard":4,"ess":140}}'::jsonb),
 ('bundle-d6-l','special','day',6,array['bundle-d6-set']::text[],null,null,0,'{}'::text[],null,0,12,'{"gems":200,"chaosite":80,"res":{"shard":12,"ess":210}}'::jsonb),
 ('bundle-d6-set','special','day',6,array['bundle-d6-s','bundle-d6-m','bundle-d6-l']::text[],null,null,0,'{}'::text[],null,0,16,'{"gems":530,"chaosite":140,"res":{"shard":16,"ess":410}}'::jsonb),
 ('bundle-d7-s','special','day',7,array['bundle-d7-set']::text[],null,null,0,'{}'::text[],null,3,0,'{"gems":120,"horn":20,"res":{"seal":3,"ess":10}}'::jsonb),
 ('bundle-d7-m','special','day',7,array['bundle-d7-set']::text[],null,null,0,'{}'::text[],null,6,8,'{"gems":250,"res":{"seal":6,"shard":8,"ess":40}}'::jsonb),
 ('bundle-d7-l','special','day',7,array['bundle-d7-set']::text[],null,null,0,'{}'::text[],null,10,15,'{"gems":400,"horn":30,"res":{"seal":10,"shard":15,"ess":50}}'::jsonb),
 ('bundle-d7-set','special','day',7,array['bundle-d7-s','bundle-d7-m','bundle-d7-l']::text[],null,null,0,'{}'::text[],null,19,23,'{"gems":920,"horn":50,"res":{"seal":19,"shard":23,"ess":100}}'::jsonb),
 ('bundle-starter','special','account',null,'{}'::text[],null,100,0,'{}'::text[],null,10,20,'{"gems":1000,"gold":20000,"res":{"seal":10,"shard":20},"regionMats":100}'::jsonb),
 ('bundle-fund-1','special','account',null,'{}'::text[],null,150,0,'{}'::text[],1,20,30,'{}'::jsonb),
 ('bundle-fund-2','special','account',null,'{}'::text[],100,null,0,'{}'::text[],2,30,50,'{}'::jsonb),
 ('bundle-fund-3','special','account',null,'{}'::text[],350,null,0,'{}'::text[],3,30,60,'{}'::jsonb),
 ('bundle-w-forge','sets','week',null,'{}'::text[],null,null,0,'{}'::text[],null,0,0,'{"gems":250,"gold":10000,"chaosite":50,"res":{"ess":100},"regionMats":200}'::jsonb),
 ('bundle-w-summon','sets','week',null,'{}'::text[],null,null,0,'{}'::text[],null,30,0,'{"gems":1000,"res":{"seal":30},"solo":{"soul":350,"awakeShard":150}}'::jsonb),
 ('bundle-w-relic','sets','week',null,'{}'::text[],null,null,0,'{}'::text[],null,0,120,'{"gems":1000,"chaosite":100,"res":{"shard":120,"ess":150}}'::jsonb),
 ('bundle-w-treasury','sets','week',null,'{}'::text[],null,null,0,'{}'::text[],null,25,60,'{"gems":3000,"horn":50,"res":{"seal":25,"shard":60,"ess":200},"solo":{"awakeShard":300}}'::jsonb),
 ('bundle-m-jarl','sets','days30',null,'{}'::text[],null,null,0,'{}'::text[],null,0,0,'{"gems":7500,"gold":100000,"chaosite":600,"res":{"ess":500},"solo":{"awakeShard":600,"scroll":3000,"wing":800},"regionMats":200}'::jsonb),
 ('bundle-p-ladya','premium','days14',null,'{}'::text[],null,null,0,'{}'::text[],null,15,60,'{"gems":3500,"gold":50000,"horn":50,"chaosite":300,"res":{"seal":15,"shard":60,"ess":400},"solo":{"soul":300,"awakeShard":300,"scroll":2000,"wing":600},"regionMats":200}'::jsonb),
 ('bundle-p-konung','premium','days30',null,'{}'::text[],null,null,0,array['edition-konung']::text[],null,30,120,'{"gems":8000,"gold":120000,"horn":50,"chaosite":600,"res":{"seal":30,"shard":120,"ess":800},"solo":{"soul":600,"awake":40,"awakeShard":400,"scroll":4000,"wing":1200,"monopoly":60,"fortune":60},"regionMats":250}'::jsonb),
 ('bundle-p-odin','premium','days30',null,'{}'::text[],null,null,30,array['edition-odin','edition-north','edition-rome']::text[],null,40,180,'{"gems":15000,"gold":200000,"horn":50,"chaosite":1000,"res":{"seal":40,"shard":180,"ess":1200},"solo":{"soul":1000,"awake":80,"awakeShard":600,"scroll":6000,"wing":2000,"monopoly":120,"fortune":120,"jackpot":20},"regionMats":300}'::jsonb),
 ('bundle-c-cup','carnival','carnival',null,'{}'::text[],null,null,0,'{}'::text[],null,5,10,'{"gems":300,"res":{"seal":5,"shard":10,"ess":30},"solo":{"awakeShard":40}}'::jsonb),
 ('bundle-c-skald','carnival','carnival',null,'{}'::text[],null,null,0,'{}'::text[],null,10,20,'{"gems":900,"res":{"seal":10,"shard":20,"ess":60},"solo":{"awakeShard":80}}'::jsonb),
 ('bundle-c-feast','carnival','carnival',null,'{}'::text[],null,null,0,'{}'::text[],null,25,45,'{"gems":2400,"horn":50,"res":{"seal":25,"shard":45,"ess":120},"solo":{"awakeShard":200}}'::jsonb),
 ('bundle-c-treasury','carnival','carnival',null,'{}'::text[],null,null,0,'{}'::text[],null,30,60,'{"gems":2600,"res":{"seal":30,"shard":60,"ess":150},"solo":{"awakeShard":250,"wing":300}}'::jsonb),
 ('bundle-c-valhalla','carnival','carnival',null,'{}'::text[],null,null,0,array['edition-carnival']::text[],null,45,150,'{"gems":14000,"res":{"seal":45,"shard":150,"ess":700},"solo":{"awake":30,"awakeShard":800,"scroll":2000,"wing":1000,"fortune":60}}'::jsonb);

/** Gift whitelist (superset of the mail version): adds the save's own resources and region materials.
 * Withdrawable red diamonds are still not a gift. */
create or replace function vvr.admin_gift_valid(p jsonb)
returns boolean language plpgsql immutable set search_path=pg_catalog as $$
declare k text;v jsonb;caps constant jsonb:='{"gold":1000000000,"gems":100000,"chaosite":100000,"horn":1000,"tokens":100000,"regionMats":100000}';
 nested constant jsonb:='{"res":["seal","shard","ess"],"mats":["ice","harbor","forest","peaks","limes","ember"],
  "solo":["soul","awake","awakeShard","scroll","wing","monopoly","fortune","jackpot"]}';
 inner_k text;inner_v jsonb;
begin
 if jsonb_typeof(p) is distinct from 'object' then return false; end if;
 for k,v in select * from jsonb_each(p) loop
  if caps ? k then
   if jsonb_typeof(v)<>'number' or v::numeric<>trunc(v::numeric) or v::numeric<1 or v::numeric>(caps->>k)::numeric then return false; end if;
  elsif nested ? k then
   if jsonb_typeof(v)<>'object' or v='{}'::jsonb then return false; end if;
   for inner_k,inner_v in select * from jsonb_each(v) loop
    if not (nested->k) ? inner_k or jsonb_typeof(inner_v)<>'number' or inner_v::numeric<>trunc(inner_v::numeric)
     or inner_v::numeric<1 or inner_v::numeric>100000 then return false; end if;
   end loop;
  else return false;
  end if;
 end loop;
 return true;
end;
$$;
alter table vvr.shop_bundles add constraint shop_bundles_gift_valid check (gift='{}'::jsonb or vvr.admin_gift_valid(gift));

/** Highest campaign stage the player has reported (analytics 'stage' events). */
create function vvr.player_stage(p_player uuid)
returns integer language sql stable set search_path=pg_catalog as $$
 select coalesce(max((e.data->>'stage')::integer),0) from vvr.analytics_events e
 where e.player_id=p_player and e.kind='stage' and e.data->>'stage' ~ '^[0-9]{1,7}$'
$$;

/** Paid-resource budget of one SKU: bundle seals/shards; the monthly card brings 30 seals (one a day). */
create function vvr.shop_sku_budget(p_sku text,out seals integer,out shards integer)
language sql stable set search_path=pg_catalog as $$
 select coalesce((select b.seals from vvr.shop_bundles b where b.sku=p_sku),case when p_sku='edition-vip' then 30 else 0 end),
        coalesce((select b.shards from vvr.shop_bundles b where b.sku=p_sku),0)
$$;

/** Orders that count for limits and caps: paid (or being refunded), or in Telegram checkout right now. */
create function vvr.shop_counted(p_player uuid,p_exclude uuid)
returns table(order_id uuid,sku text,at timestamptz) language sql stable set search_path=pg_catalog as $$
 select o.id,o.sku,coalesce(o.paid_at,o.created_at) from vvr.stars_orders o join vvr.assortment_orders a on a.order_id=o.id
 where o.player_id=p_player and o.id is distinct from p_exclude
   and (o.status in ('paid','refunding') or (o.status='pending' and a.checkout_query is not null
        and o.created_at>clock_timestamp()-interval '15 minutes'))
$$;

/** Paid caps over a rolling 30 days: 200 summon seals and 800 relic shards from all paid offers. Null when the SKU
 * fits now, otherwise the moment it will fit. Nothing paid is ever replaced: the offer simply waits. */
create function vvr.shop_cap_until(p_player uuid,p_sku text,p_exclude uuid default null)
returns timestamptz language plpgsql stable set search_path=pg_catalog as $$
declare need record;t timestamptz;s integer;h integer;now_ts timestamptz:=clock_timestamp();
begin
 select * into need from vvr.shop_sku_budget(p_sku);
 if need.seals=0 and need.shards=0 then return null; end if;
 for t in select now_ts union select c.at+interval '30 days' from vvr.shop_counted(p_player,p_exclude) c
   where c.at+interval '30 days'>now_ts order by 1 loop
  select coalesce(sum(b.seals),0),coalesce(sum(b.shards),0) into s,h
   from vvr.shop_counted(p_player,p_exclude) c cross join lateral vvr.shop_sku_budget(c.sku) b where c.at>t-interval '30 days';
  if s+need.seals<=200 and h+need.shards<=800 then return case when t=now_ts then null else t end; end if;
 end loop;
 return null;
end;
$$;

/** Whether the player can buy a bundle now: {available, reason, availableAt}. */
create function vvr.shop_offer_check(p_player uuid,p_sku text,p_exclude uuid default null)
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
 if cap is not null then return jsonb_build_object('available',false,'reason','cap','availableAt',cap); end if;
 return '{"available":true}';
end;
$$;

/** Monthly card days chain: each paid card (and «Наследие Одина») adds 30 days after the current end. */
create function vvr.vip_until(p_player uuid)
returns timestamptz language plpgsql stable set search_path=pg_catalog as $$
declare until timestamptz;r record;
begin
 for r in select o.paid_at,case when o.sku='edition-vip' then 30 else b.vip_days end as days
  from vvr.stars_orders o left join vvr.shop_bundles b on b.sku=o.sku
  where o.player_id=p_player and o.status='paid' and o.paid_at is not null and (o.sku='edition-vip' or b.vip_days>0)
  order by o.paid_at,o.id loop
  until:=greatest(coalesce(until,r.paid_at),r.paid_at)+make_interval(days=>r.days);
 end loop;
 return until;
end;
$$;

create or replace function public.vvr_assortment_order(p_player uuid,p_sku text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare offer vvr.stars_offers; current_season uuid; active_order uuid; checkout text; check_result jsonb; cap timestamptz;
begin
 perform 1 from vvr.players where id=p_player for no key update;
 if not found or not vvr.assortment_open(p_player) then return '{"status":"unavailable"}'; end if;
 select * into offer from vvr.stars_offers where sku=p_sku and (sku like 'edition-%' or sku like 'bundle-%') and not active and gems=0;
 if not found or offer.sku='edition-flag' then return '{"status":"unknown_offer"}'; end if;
 if offer.sku like 'bundle-%' then
  check_result:=vvr.shop_offer_check(p_player,offer.sku);
  if not (check_result->>'available')::boolean then return jsonb_build_object('status','not_available')||check_result; end if;
 elsif offer.sku='edition-vip' then
  -- The monthly card extends an active one; only the paid caps can hold it back.
  cap:=vvr.shop_cap_until(p_player,offer.sku);
  if cap is not null then return jsonb_build_object('status','not_available','reason','cap','availableAt',cap); end if;
 end if;
 if offer.sku='edition-pass' then
  select id into current_season from vvr.assortment_seasons
   where starts_at<=clock_timestamp() and ends_at>clock_timestamp() order by starts_at desc,id limit 1;
  if not found then return '{"status":"season_closed"}'; end if;
 end if;
 if offer.sku like 'edition-%' and offer.sku<>'edition-vip' and exists(select from vvr.stars_orders o join vvr.assortment_orders a on a.order_id=o.id
    where o.player_id=p_player and o.sku=offer.sku and o.status in ('paid','refunding')
      and a.season_id is not distinct from current_season) then
  return '{"status":"owned"}';
 end if;
 select o.id,a.checkout_query into active_order,checkout from vvr.stars_orders o join vvr.assortment_orders a on a.order_id=o.id
  where o.player_id=p_player and o.sku=offer.sku and o.status='pending' and a.season_id is not distinct from current_season
    and (a.checkout_query is not null or o.created_at>clock_timestamp()-interval '15 minutes')
  order by o.created_at desc limit 1;
 if checkout is not null then return '{"status":"awaiting_payment"}'; end if;
 if active_order is null then
  insert into vvr.stars_orders(player_id,sku,stars,gems) values(p_player,offer.sku,offer.stars,0) returning id into active_order;
  insert into vvr.assortment_orders values(active_order,current_season,null);
 end if;
 return jsonb_build_object('status','ok','order',active_order,'title',offer.title,'stars',offer.stars,
  'kind',case when offer.sku like 'bundle-%' then 'bundle' else 'edition' end);
end;
$$;

create or replace function public.vvr_assortment_precheck(p_order uuid,p_telegram text,p_stars integer,p_query text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare paid vvr.stars_orders; sale vvr.assortment_orders;
begin
 if not exists(select from vvr.assortment_orders where order_id=p_order) then return null; end if;
 select * into paid from vvr.stars_orders where id=p_order for update;
 if not found or paid.status<>'pending' or paid.stars<>p_stars or not exists(
  select from vvr.players where id=paid.player_id and telegram_id=p_telegram
 ) or p_query is null or char_length(p_query) not between 1 and 128 then return false; end if;
 perform 1 from vvr.players where id=paid.player_id for no key update;
 select * into strict sale from vvr.assortment_orders where order_id=p_order for update;
 if sale.checkout_query is not null then return sale.checkout_query=p_query; end if;
 if paid.created_at<=clock_timestamp()-interval '15 minutes' or not vvr.assortment_open(paid.player_id) then return false; end if;
 if sale.season_id is not null and not exists(select from vvr.assortment_seasons
   where id=sale.season_id and starts_at<=clock_timestamp() and ends_at>clock_timestamp()) then return false; end if;
 -- Limits and caps again at the moment of payment, counting other orders already in checkout.
 if paid.sku like 'bundle-%' and not (vvr.shop_offer_check(paid.player_id,paid.sku,p_order)->>'available')::boolean then return false; end if;
 if paid.sku='edition-vip' and vvr.shop_cap_until(paid.player_id,paid.sku,p_order) is not null then return false; end if;
 update vvr.assortment_orders set checkout_query=p_query where order_id=p_order;
 return true;
end;
$$;

create or replace function vvr.assortment_accept_order()
returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 if old.status='pending' and new.status='paid' and (new.sku like 'edition-%' or new.sku like 'bundle-%') and
    not exists(select from vvr.assortment_orders where order_id=new.id and checkout_query is not null) then
  raise exception 'assortment_checkout_required' using errcode='22023';
 end if;
 return new;
end;
$$;

/** A paid bundle (and the monthly card's 500 gems) becomes one letter in the player's mail; a refund before the
 * claim closes the letter. Funds have no letter: their rewards are claimed step by step in the game. */
create function vvr.shop_deliver()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare gift jsonb;title text;mail uuid;
begin
 if old.status='pending' and new.status='paid' then
  select case when new.sku='edition-vip' then '{"gems":500}'::jsonb else b.gift end into gift
   from vvr.stars_offers s left join vvr.shop_bundles b on b.sku=s.sku where s.sku=new.sku;
  if gift is null or gift='{}'::jsonb or exists(select from vvr.shop_deliveries where order_id=new.id) then return new; end if;
  select left(s.title,80) into title from vvr.stars_offers s where s.sku=new.sku;
  insert into vvr.admin_mail(operation,subject,body,payload,target,recipients,created_by,expires_at)
   values(new.id,title,'Спасибо за покупку в Лавке! Награды набора «'||title||'» — заберите их здесь.',gift,'one',1,
    'shop:'||new.sku,clock_timestamp()+interval '3650 days') returning id into mail;
  insert into vvr.admin_mail_recipients(mail_id,player_id) values(mail,new.player_id);
  insert into vvr.shop_deliveries(order_id,mail_id) values(new.id,mail);
 elsif new.status='refunded' and old.status<>'refunded' then
  update vvr.admin_mail m set expires_at=clock_timestamp() from vvr.shop_deliveries d
   where d.order_id=new.id and m.id=d.mail_id and not exists(
    select from vvr.admin_mail_recipients r where r.mail_id=d.mail_id and r.claimed_at is not null);
 end if;
 return new;
end;
$$;
create trigger shop_deliver after update of status on vvr.stars_orders for each row execute function vvr.shop_deliver();

/** Owner refunds: a bundle whose letter is already claimed cannot be refunded (the player keeps the goods). */
create or replace function public.vvr_stars_refund_begin(p_actor uuid,p_order uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare admin_role text:=vvr.require_admin(p_actor); o vvr.stars_orders; telegram text;
begin
 if admin_role<>'owner' then raise exception 'owner_required' using errcode='42501'; end if;
 select * into o from vvr.stars_orders where id=p_order for update;
 if not found then return '{"status":"unknown_order"}'; end if;
 if o.status<>'paid' then return jsonb_build_object('status','not_paid','current',o.status); end if;
 if exists(select from vvr.shop_deliveries d join vvr.admin_mail_recipients r on r.mail_id=d.mail_id
   where d.order_id=o.id and r.claimed_at is not null) then return '{"status":"gift_claimed"}'; end if;
 if o.gems>0 then
  update vvr.wallets set balance=balance-o.gems where player_id=o.player_id and resource='paid_gems' and balance>=o.gems;
  if not found then return '{"status":"gems_spent"}'; end if;
 end if;
 update vvr.stars_orders set status='refunding' where id=o.id;
 select telegram_id into telegram from vvr.players where id=o.player_id;
 return jsonb_build_object('status','ok','telegram',telegram,'charge',o.charge_id,'stars',o.stars);
end;
$$;

create or replace function public.vvr_assortment_state(p_player uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 with season as (select * from vvr.assortment_seasons where starts_at<=statement_timestamp()
   and ends_at>statement_timestamp() order by starts_at desc,id limit 1),
 paid as (select o.sku from vvr.stars_orders o join vvr.assortment_orders a on a.order_id=o.id
   where o.player_id=p_player and o.status='paid')
 select jsonb_build_object('open',vvr.assortment_open(p_player),
  'vipUntil',(select case when u>statement_timestamp() then u end from vvr.vip_until(p_player) u),
  'season',(select jsonb_build_object('title',s.title,'endsAt',s.ends_at,
    'freeGoal',exists(select from vvr.score_events e where e.player_id=p_player and e.occurred_at>=s.starts_at and e.occurred_at<s.ends_at),
    'id',s.id,
    'participation',(select least(count(*),100) from vvr.score_events e where e.player_id=p_player and e.occurred_at>=s.starts_at and e.occurred_at<s.ends_at),
    'pass',exists(select from vvr.stars_orders o join vvr.assortment_orders a on a.order_id=o.id
      where a.season_id=s.id and o.player_id=p_player and o.sku='edition-pass' and o.status='paid')) from season s),
  'owned',coalesce((select jsonb_agg(distinct x) from (
    select sku as x from paid where sku in ('edition-north','edition-rome','edition-flag')
    union select unnest(b.cosmetics) from paid join vvr.shop_bundles b on b.sku=paid.sku
    -- The mariner's flag is a gift for the first purchase of anything but support.
    union select 'edition-flag' where exists(select from vvr.stars_orders o where o.player_id=p_player and o.status='paid'
      and o.sku not like 'support-%' and o.sku<>'test-1')) owned),'[]'::jsonb),
  'adsOpen',vvr.network_allowed(p_player,'rewarded_ads'),
  'adTokens',(select count(*) from vvr.rewarded_impressions where player_id=p_player and completed_on is not null),
  'offers',(select jsonb_agg(jsonb_build_object('sku',sku,'title',title,'stars',stars) order by sort)
    from vvr.stars_offers where sku like 'edition-%'),
  'stage',vvr.player_stage(p_player),
  'funds',coalesce((select jsonb_agg(distinct b.fund) from paid join vvr.shop_bundles b on b.sku=paid.sku where b.fund is not null),'[]'::jsonb),
  'caps',(select jsonb_build_object('seals',coalesce(sum(g.seals),0),'shards',coalesce(sum(g.shards),0),'maxSeals',200,'maxShards',800)
    from vvr.shop_counted(p_player,null) c cross join lateral vvr.shop_sku_budget(c.sku) g where c.at>clock_timestamp()-interval '30 days'),
  'bundles',coalesce((select jsonb_agg(jsonb_build_object('sku',s.sku,'stars',s.stars)||vvr.shop_offer_check(p_player,s.sku) order by s.sort)
    from vvr.stars_offers s join vvr.shop_bundles b on b.sku=s.sku
    where vvr.shop_offer_check(p_player,s.sku)->>'reason' is distinct from 'not_today'
      and vvr.shop_offer_check(p_player,s.sku)->>'reason' is distinct from 'carnival_closed'),'[]'::jsonb))
$$;

revoke all on function vvr.player_stage(uuid),vvr.shop_sku_budget(text),vvr.shop_counted(uuid,uuid),vvr.shop_cap_until(uuid,text,uuid),
 vvr.shop_offer_check(uuid,text,uuid),vvr.vip_until(uuid),vvr.shop_deliver() from public,anon,authenticated,service_role;
revoke all on function public.vvr_assortment_order(uuid,text),public.vvr_assortment_precheck(uuid,text,int,text),
 public.vvr_assortment_state(uuid),public.vvr_stars_refund_begin(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.vvr_assortment_order(uuid,text),public.vvr_assortment_precheck(uuid,text,int,text),
 public.vvr_assortment_state(uuid),public.vvr_stars_refund_begin(uuid,uuid) to service_role;
notify pgrst,'reload schema';
