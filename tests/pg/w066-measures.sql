-- #81 measurements: the Shop funnel linked by order id, the client callback is never a payment, repeated webhooks
-- and double taps add nothing, the limit that holds an offer is named, realm and chapter facts pass the filters.
begin;
update vvr.network_features set enabled=true where name in ('stars_shop','stars_assortment');
do $$
declare
  owner_id uuid := vvr.resolve_player('33001','Measure owner');
  a uuid := vvr.resolve_player('33002','Measure A');
  b uuid := vvr.resolve_player('33003','Measure B');
  c uuid := vvr.resolve_player('33004','Measure C');
  s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); sb uuid := gen_random_uuid();
  dow int := extract(isodow from clock_timestamp() at time zone 'UTC');
  today_s text := 'bundle-d'||dow||'-s';
  r jsonb; o uuid; o2 uuid; ob uuid; mail uuid; rep jsonb; row jsonb; i int;
begin
  delete from vvr.admin_access where role='owner';
  insert into vvr.admin_access(player_id,role) values(owner_id,'owner');
  insert into vvr.admin_credentials(player_id,login,password_hash,unlocked_until)
   values(owner_id,'measureowner',extensions.crypt('x',extensions.gen_salt('bf',4)),clock_timestamp()+interval '1 hour')
   on conflict (player_id) do update set unlocked_until=excluded.unlocked_until;
  assert has_function_privilege('service_role','public.vvr_measures_report(uuid,int,text)','EXECUTE');
  assert not has_function_privilege('anon','public.vvr_measures_report(uuid,int,text)','EXECUTE');
  assert not has_function_privilege('service_role','vvr.shop_cap_kind(uuid,text,uuid)','EXECUTE');
  begin perform public.vvr_measures_report(a,14,'real'); assert false,'players cannot read the report';
  exception when others then null; end;

  -- The Shop opened twice, three offers seen; a second report of the same SKU in another session counts that session.
  r:=public.vvr_track(a,jsonb_build_array(
   jsonb_build_object('kind','shop_open','session',s1,'ago',0,'from','shop'),
   jsonb_build_object('kind','shop_open','session',s1,'ago',0,'from','chest'),
   jsonb_build_object('kind','shop_open','session',s1,'ago',0,'from','casino'),            -- unknown source: dropped
   jsonb_build_object('kind','offer_view','session',s1,'ago',0,'sku',today_s,'from','shop'),
   jsonb_build_object('kind','offer_view','session',s1,'ago',0,'sku','bundle-w-forge','from','chest'),
   jsonb_build_object('kind','offer_view','session',s2,'ago',0,'sku',today_s,'from','shop')));
  assert (r->>'stored')::int=5, r::text;

  -- Double tap: the second order request returns the same pending order, so one invoice.
  r:=public.vvr_assortment_order(a,today_s); o:=(r->>'order')::uuid;
  assert (public.vvr_assortment_order(a,today_s)->>'order')::uuid=o;
  -- Telegram's callback «paid» arrives (twice) before the webhook: stored once, and it is not a payment.
  r:=public.vvr_track(a,jsonb_build_array(
   jsonb_build_object('kind','checkout','session',s1,'ago',0,'sku',today_s,'order',o,'result','paid'),
   jsonb_build_object('kind','checkout','session',s1,'ago',0,'sku',today_s,'order',o,'result','paid')));
  assert (r->>'stored')::int=1, r::text;
  assert (public.vvr_track(a,jsonb_build_array(jsonb_build_object('kind','checkout','session',s2,'ago',0,'sku',today_s,'order',o,'result','paid')))->>'stored')::int=0;
  rep:=public.vvr_measures_report(owner_id,14,'real');
  select x into row from jsonb_array_elements(rep->'shop'->'stars') x where x->>'sku'=today_s;
  assert (row->>'views')::int=2 and (row->>'invoices')::int=1 and (row->>'clientPaid')::int=1 and (row->>'paid')::int=0
   and (row->>'mailed')::int=0 and (row->>'stars')::int=0, row::text;
  -- The webhook confirms it; a repeated webhook is a duplicate: one paid order, one letter.
  assert public.vvr_assortment_precheck(o,'33002',50,'mq-1');
  assert public.vvr_stars_paid(o,'33002',50,'m-charge-1')->>'status'='ok';
  assert public.vvr_stars_paid(o,'33002',50,'m-charge-1')->>'status'='duplicate';
  select d.mail_id into mail from vvr.shop_deliveries d where d.order_id=o;
  rep:=public.vvr_measures_report(owner_id,14,'real');
  select x into row from jsonb_array_elements(rep->'shop'->'stars') x where x->>'sku'=today_s;
  assert (row->>'paid')::int=1 and (row->>'mailed')::int=1 and (row->>'claimed')::int=0 and (row->>'stars')::int=50, row::text;
  assert public.vvr_mail_claim(a,mail)->>'status'='ok';
  rep:=public.vvr_measures_report(owner_id,14,'real');
  select x into row from jsonb_array_elements(rep->'shop'->'stars') x where x->>'sku'=today_s;
  assert (row->>'claimed')::int=1, row::text;

  -- A declined payment: an invoice and a «cancelled» callback, no payment, no letter.
  r:=public.vvr_assortment_order(a,'bundle-w-forge'); o2:=(r->>'order')::uuid; assert r->>'status'='ok', r::text;
  perform public.vvr_track(a,jsonb_build_array(jsonb_build_object('kind','checkout','session',s1,'ago',0,'sku','bundle-w-forge','order',o2,'result','cancelled')));
  rep:=public.vvr_measures_report(owner_id,14,'real');
  select x into row from jsonb_array_elements(rep->'shop'->'stars') x where x->>'sku'='bundle-w-forge';
  assert (row->>'invoices')::int=1 and (row->>'clientCancelled')::int=1 and (row->>'paid')::int=0 and (row->>'mailed')::int=0
   and (row->>'stars')::int=0 and (row->>'views')::int=1, row::text;

  -- Callbacks only for the player's own orders of that SKU; a made-up or someone else's order is dropped.
  r:=public.vvr_assortment_order(b,'bundle-w-forge'); ob:=(r->>'order')::uuid;
  r:=public.vvr_track(a,jsonb_build_array(
   jsonb_build_object('kind','checkout','session',s1,'ago',0,'sku','bundle-w-forge','order',ob,'result','paid'),
   jsonb_build_object('kind','checkout','session',s1,'ago',0,'sku','bundle-w-forge','order',gen_random_uuid(),'result','paid'),
   jsonb_build_object('kind','checkout','session',s1,'ago',0,'sku',today_s,'order',o2,'result','paid'),
   jsonb_build_object('kind','checkout','session',s1,'ago',0,'sku','bundle-w-forge','order',o2,'result','refund')));
  assert (r->>'stored')::int=0, r::text;

  -- A refund after payment, before the letter is claimed.
  assert public.vvr_assortment_precheck(ob,'33003',250,'mq-b');
  perform public.vvr_stars_paid(ob,'33003',250,'m-charge-b');
  assert public.vvr_stars_refund_begin(owner_id,ob)->>'status'='ok';
  perform public.vvr_stars_refund_finish(owner_id,ob,true);
  rep:=public.vvr_measures_report(owner_id,14,'real');
  select x into row from jsonb_array_elements(rep->'shop'->'stars') x where x->>'sku'='bundle-w-forge';
  assert (row->>'invoices')::int=2 and (row->>'paid')::int=1 and (row->>'refunded')::int=1 and (row->>'stars')::int=0, row::text;
  assert (rep->'shop'->'opens'->>'shop')::int=1 and (rep->'shop'->'opens'->>'chest')::int=1, rep->>'shop';

  -- Stars, gold and paid gems are not mixed: game purchases are listed by currency, Stars callbacks never there.
  perform public.vvr_track(a,jsonb_build_array(
   jsonb_build_object('kind','purchase','session',s1,'ago',0,'sku','arena-potion','currency','gold','price',500),
   jsonb_build_object('kind','purchase','session',s1,'ago',0,'sku','horn','currency','paid_gems','price',30)));
  rep:=public.vvr_measures_report(owner_id,14,'real');
  assert rep->'shop'->'game'='[{"count":1,"total":500,"currency":"gold"},{"count":1,"total":30,"currency":"paid_gems"}]'::jsonb, rep->'shop'->>'game';

  -- The limit that holds an offer is named: shards, seals or both (30-day paid caps 200 seals / 800 shards).
  for i in 1..5 loop
   insert into vvr.stars_orders(id,player_id,sku,stars,gems,status,charge_id,paid_at)
    values(gen_random_uuid(),c,'bundle-p-odin',5000,0,'paid','m-cap-'||i,clock_timestamp()-make_interval(days=>i)) returning id into o;
   insert into vvr.assortment_orders(order_id) values(o);
  end loop;  -- 200 seals, 900 shards
  assert vvr.shop_cap_kind(c,'bundle-w-relic')='shards';
  assert vvr.shop_cap_kind(c,'bundle-w-summon')='seals';
  assert vvr.shop_cap_kind(c,'bundle-w-treasury')='both';
  assert vvr.shop_cap_kind(a,'bundle-w-relic') is null;
  r:=vvr.shop_offer_check(c,'bundle-w-relic'); assert r->>'reason'='cap' and r->>'cap'='shards', r::text;
  r:=vvr.shop_offer_check(c,'bundle-w-summon'); assert r->>'reason'='cap' and r->>'cap'='seals', r::text;
  r:=public.vvr_assortment_order(c,'bundle-w-treasury'); assert r->>'reason'='cap' and r->>'cap'='both', r::text;

  -- Царство тьмы: 4 Chaosite is below the entry (band 0-4, short 1), 5 is enough; a run started and ended.
  r:=public.vvr_track(a,jsonb_build_array(
   jsonb_build_object('kind','realm_open','session',s1,'ago',0,'band','0-4','floor',3,'first',true,'short',1),
   jsonb_build_object('kind','realm_open','session',s2,'ago',0,'band','5-24','floor',3,'first',true,'short',0),
   jsonb_build_object('kind','realm_open','session',sb,'ago',0,'band','5-24','floor',2,'first',false,'short',0),
   jsonb_build_object('kind','realm_open','session',s1,'ago',0,'band','lots','floor',3,'first',true,'short',0),   -- unknown band
   jsonb_build_object('kind','realm_run','session',s2,'ago',0,'phase','start','floor',3,'first',true),
   jsonb_build_object('kind','realm_run','session',s2,'ago',0,'phase','finish','floor',3,'first',true,'win',true,'rooms',6),
   jsonb_build_object('kind','realm_run','session',sb,'ago',0,'phase','start','floor',2,'first',false),
   jsonb_build_object('kind','realm_run','session',sb,'ago',0,'phase','finish','floor',2,'first',false,'win',false,'rooms',2),
   jsonb_build_object('kind','realm_run','session',sb,'ago',0,'phase','finish','floor',2,'first',false,'rooms',2)));  -- no outcome
  assert (r->>'stored')::int=7, r::text;
  -- Chapter rewards: mission, stage, first or repeat, gems; extra fields (a nickname, a Telegram id) are never stored.
  r:=public.vvr_track(a,jsonb_build_array(
   jsonb_build_object('kind','chapter_reward','session',s1,'ago',0,'mission',1,'stage',11,'first',true,'gems',100,'nick','Сигрид','telegram','33002'),
   jsonb_build_object('kind','chapter_reward','session',s1,'ago',0,'mission',2,'stage',21,'first',false,'gems',50),
   jsonb_build_object('kind','chapter_reward','session',s1,'ago',0,'mission',3,'stage',31,'first',false,'gems',-5)));
  assert (r->>'stored')::int=2, r::text;
  assert not exists(select from vvr.analytics_events where player_id=a and (data ? 'nick' or data ? 'telegram'));
  rep:=public.vvr_measures_report(owner_id,14,'real');
  assert rep->'realm'->'opens'->'0-4'->>'players'='1' and rep->'realm'->'opens'->'5-24'->>'players'='1', rep->>'realm';
  assert (rep->'realm'->>'starts')::int=2 and (rep->'realm'->>'startsFirst')::int=1 and (rep->'realm'->>'finishes')::int=2
   and (rep->'realm'->>'wins')::int=1, rep->>'realm';
  assert rep->'chapter'='{"gems":150,"first":1,"claims":2,"repeat":1,"players":1}'::jsonb, rep->>'chapter';
  -- The test scope keeps admins apart.
  assert (public.vvr_measures_report(owner_id,14,'test')->'chapter'->>'claims')::int=0;
end $$;
rollback;
