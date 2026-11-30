-- Shop 2.0: catalog, limits, caps, delivery to mail, monthly card extension, funds, refunds.
begin;
update vvr.network_features set enabled=true where name in ('stars_shop','stars_assortment');
do $$
declare
  owner_id uuid := vvr.resolve_player('32001','Shop owner');
  a uuid := vvr.resolve_player('32002','Shop A');
  b uuid := vvr.resolve_player('32003','Shop B');
  dow int := extract(isodow from clock_timestamp() at time zone 'UTC');
  today_s text := 'bundle-d'||dow||'-s'; today_set text := 'bundle-d'||dow||'-set';
  other_s text := 'bundle-d'||(dow%7+1)||'-s';
  r jsonb; o uuid; mail uuid; st jsonb; n int; until timestamptz;
  charge int := 0;
begin
  -- Every approved bundle is seeded, closed for sale in the gem list, with a valid gift (funds: none).
  assert (select count(*) from vvr.shop_bundles)=45;
  assert not exists(select from vvr.stars_offers where sku like 'bundle-%' and (active or gems<>0));
  assert (select stars from vvr.stars_offers where sku='bundle-p-odin')=5000 and (select stars from vvr.stars_offers where sku='bundle-p-ladya')=1500;
  assert (select gift->>'gems' from vvr.shop_bundles where sku='bundle-p-konung')='8000';
  assert (select count(*) from vvr.shop_bundles where fund is not null and gift='{}'::jsonb)=3;
  assert vvr.admin_gift_valid('{"solo":{"scroll":5},"regionMats":3}') and not vvr.admin_gift_valid('{"redDiamonds":1}');

  delete from vvr.admin_access where role='owner';
  insert into vvr.admin_access(player_id,role) values(owner_id,'owner');
  insert into vvr.admin_credentials(player_id,login,password_hash,unlocked_until)
   values(owner_id,'shopowner',extensions.crypt('x',extensions.gen_salt('bf',4)),clock_timestamp()+interval '1 hour')
   on conflict (player_id) do update set unlocked_until=excluded.unlocked_until;
  -- The game server (service_role) can call the public functions and nothing else; players cannot.
  assert has_function_privilege('service_role','public.vvr_assortment_order(uuid,text)','EXECUTE');
  assert has_function_privilege('service_role','public.vvr_assortment_state(uuid)','EXECUTE');
  assert not has_function_privilege('anon','public.vvr_assortment_order(uuid,text)','EXECUTE');
  assert not has_table_privilege('service_role','vvr.shop_bundles','SELECT');
  assert not has_function_privilege('authenticated','vvr.shop_offer_check(uuid,text,uuid)','EXECUTE');

  -- State: only today's daily themes and no carnival outside days 1-7.
  st:=public.vvr_assortment_state(a);
  assert exists(select from jsonb_array_elements(st->'bundles') x where x->>'sku'=today_s);
  assert not exists(select from jsonb_array_elements(st->'bundles') x where x->>'sku'=other_s);
  assert exists(select from jsonb_array_elements(st->'bundles') x where x->>'sku' like 'bundle-c-%')
     = (extract(day from clock_timestamp() at time zone 'UTC')<=7), st::text;
  assert public.vvr_assortment_order(a,other_s)->>'reason'='not_today';

  -- Buy today's small gift: pre-checkout, payment, one letter with exactly the catalog gift.
  r:=public.vvr_assortment_order(a,today_s); assert r->>'status'='ok' and r->>'kind'='bundle', r::text; o:=(r->>'order')::uuid;
  assert (public.vvr_assortment_order(a,today_s)->>'order')::uuid=o;  -- the same pending order is reused
  assert public.vvr_assortment_precheck(o,'32002',50,'q-1');
  charge:=charge+1; r:=public.vvr_stars_paid(o,'32002',50,'charge-'||charge); assert r->>'status'='ok', r::text;
  select d.mail_id into mail from vvr.shop_deliveries d where d.order_id=o; assert mail is not null;
  assert (select payload from vvr.admin_mail where id=mail)=(select gift from vvr.shop_bundles where sku=today_s);
  assert (public.vvr_mail_claim(a,mail)->>'status')='ok' and (public.vvr_mail_claim(a,mail)->>'status')='already';
  assert (public.vvr_stars_paid(o,'32002',50,'charge-'||charge)->>'status')='duplicate';
  assert (select count(*) from vvr.shop_deliveries d join vvr.stars_orders s on s.id=d.order_id where s.player_id=a)=1;
  -- Daily limit and the «Комплект дня» conflict.
  r:=public.vvr_assortment_order(a,today_s); assert r->>'reason'='limit', r::text;
  r:=public.vvr_assortment_order(a,today_set); assert r->>'reason'='conflict', r::text;

  -- Funds: sold only within reach of the stage; paid funds give no letter and show in state.
  assert public.vvr_assortment_order(a,'bundle-fund-2')->>'reason'='stage';
  insert into vvr.analytics_events(player_id,session_id,kind,at,data) values(a,gen_random_uuid(),'stage',clock_timestamp(),'{"stage":120}');
  r:=public.vvr_assortment_order(a,'bundle-fund-2'); assert r->>'status'='ok', r::text; o:=(r->>'order')::uuid;
  assert public.vvr_assortment_precheck(o,'32002',500,'q-f2');
  charge:=charge+1; perform public.vvr_stars_paid(o,'32002',500,'charge-'||charge);
  assert not exists(select from vvr.shop_deliveries where order_id=o);
  assert public.vvr_assortment_state(a)->'funds' @> '[2]'::jsonb;
  assert public.vvr_assortment_order(a,'bundle-fund-2')->>'reason'='owned';
  assert public.vvr_assortment_order(a,'bundle-fund-3')->>'reason'='stage';
  insert into vvr.analytics_events(player_id,session_id,kind,at,data) values(a,gen_random_uuid(),'stage',clock_timestamp(),'{"stage":150}');
  assert public.vvr_assortment_order(a,'bundle-fund-1')->>'reason'='stage_passed';

  -- Monthly card: 500 gems by letter; a second card and «Наследие Одина» extend the end date by 30 days each.
  r:=public.vvr_assortment_order(b,'edition-vip'); o:=(r->>'order')::uuid;
  assert public.vvr_assortment_precheck(o,'32003',250,'q-v1'); charge:=charge+1; perform public.vvr_stars_paid(o,'32003',250,'charge-'||charge);
  assert (select m.payload from vvr.shop_deliveries d join vvr.admin_mail m on m.id=d.mail_id where d.order_id=o)='{"gems":500}'::jsonb;
  until:=(public.vvr_assortment_state(b)->>'vipUntil')::timestamptz;
  r:=public.vvr_assortment_order(b,'edition-vip'); assert r->>'status'='ok', r::text; o:=(r->>'order')::uuid;
  assert public.vvr_assortment_precheck(o,'32003',250,'q-v2'); charge:=charge+1; perform public.vvr_stars_paid(o,'32003',250,'charge-'||charge);
  assert (public.vvr_assortment_state(b)->>'vipUntil')::timestamptz between until+interval '29 days 23 hours' and until+interval '30 days 1 hour';
  r:=public.vvr_assortment_order(b,'bundle-p-odin'); o:=(r->>'order')::uuid;
  assert public.vvr_assortment_precheck(o,'32003',5000,'q-odin'); charge:=charge+1; perform public.vvr_stars_paid(o,'32003',5000,'charge-'||charge);
  assert (public.vvr_assortment_state(b)->>'vipUntil')::timestamptz between until+interval '59 days 23 hours' and until+interval '60 days 1 hour';
  st:=public.vvr_assortment_state(b);
  assert st->'owned' @> '["edition-odin","edition-north","edition-rome","edition-flag"]'::jsonb, st->>'owned';
  assert public.vvr_assortment_order(b,'edition-flag')->>'status'='unknown_offer';  -- the flag is a gift now
  assert not (public.vvr_assortment_state(owner_id)->'owned' ? 'edition-flag');
  assert public.vvr_assortment_order(b,'bundle-p-odin')->>'reason'='limit';

  -- Caps (200 seals / 800 shards per 30 days): the offer becomes unavailable in advance, nothing is replaced.
  -- b already holds 30+30 (cards) + 40 (Odin) = 100 seals. Summon chest (+30) fits, Konung (+30) fits, Valhalla-sized does not.
  r:=public.vvr_assortment_order(b,'bundle-w-summon'); o:=(r->>'order')::uuid;
  assert public.vvr_assortment_precheck(o,'32003',500,'q-s'); charge:=charge+1; perform public.vvr_stars_paid(o,'32003',500,'charge-'||charge);
  r:=public.vvr_assortment_order(b,'bundle-p-konung'); o:=(r->>'order')::uuid;
  assert public.vvr_assortment_precheck(o,'32003',3000,'q-k'); charge:=charge+1; perform public.vvr_stars_paid(o,'32003',3000,'charge-'||charge);
  st:=public.vvr_assortment_state(b);
  assert (st->'caps'->>'seals')::int=160, st->>'caps';
  r:=public.vvr_assortment_order(b,'bundle-w-treasury'); -- +25 seals: 185, fits
  assert r->>'status'='ok', r::text;
  r:=public.vvr_assortment_order(b,'bundle-p-ladya');    -- +15 with the pending treasury not yet in checkout: fits
  assert r->>'status'='ok', r::text;
  o:=(public.vvr_assortment_order(b,'bundle-w-treasury')->>'order')::uuid;
  assert public.vvr_assortment_precheck(o,'32003',1000,'q-t'); -- treasury enters checkout: 185 counted
  o:=(public.vvr_assortment_order(b,'bundle-p-ladya')->>'order')::uuid;
  assert public.vvr_assortment_precheck(o,'32003',1500,'q-l');  -- 185+15=200: exactly at the cap, allowed
  assert public.vvr_assortment_order(b,'bundle-w-relic')->>'status'='ok'; -- relic chest has no seals
  assert public.vvr_assortment_order(b,'edition-vip')->>'reason'='cap';    -- +30 seals: refused before any invoice
  assert (public.vvr_assortment_order(b,'edition-vip')->>'availableAt')::timestamptz>clock_timestamp()+interval '29 days';
  assert public.vvr_assortment_order(b,'bundle-m-jarl')->>'status'='ok';   -- the $50 set never meets the cap

  -- Refunds: an unclaimed letter closes on refund; an owner refund is refused once the gift is claimed.
  select d.order_id,d.mail_id into o,mail from vvr.shop_deliveries d join vvr.stars_orders s on s.id=d.order_id
   where s.player_id=b and s.sku='bundle-w-summon';
  r:=public.vvr_stars_refund_begin(owner_id,o); assert r->>'status'='ok', r::text;
  perform public.vvr_stars_refund_finish(owner_id,o,true);
  assert public.vvr_mail_claim(b,mail)->>'status'='expired';
  select d.order_id,d.mail_id into o,mail from vvr.shop_deliveries d join vvr.stars_orders s on s.id=d.order_id
   where s.player_id=b and s.sku='bundle-p-konung';
  assert public.vvr_mail_claim(b,mail)->>'status'='ok';
  assert public.vvr_stars_refund_begin(owner_id,o)->>'status'='gift_claimed';
  -- A refunded monthly card no longer extends the date.
  until:=(public.vvr_assortment_state(b)->>'vipUntil')::timestamptz;
  select s.id into o from vvr.stars_orders s where s.player_id=b and s.sku='edition-vip' order by s.paid_at desc limit 1;
  select d.mail_id into mail from vvr.shop_deliveries d where d.order_id=o;
  perform public.vvr_stars_refund_begin(owner_id,o); perform public.vvr_stars_refund_finish(owner_id,o,true);
  assert (public.vvr_assortment_state(b)->>'vipUntil')::timestamptz<until-interval '29 days';

  -- Closed shop: no orders at all.
  update vvr.network_features set enabled=false where name='stars_assortment';
  assert public.vvr_assortment_order(a,'bundle-w-forge')->>'status'='unavailable';
end $$;
rollback;
