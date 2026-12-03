-- Android, 3 Dec: an invoice for today's bundle was closed without paying. The client now sends Telegram's «cancelled»
-- within a second (and with keepalive on hide); a resend of the same batch must not add a second fact. The order stays
-- pending with nothing delivered: the callback is never a payment.
begin;
update vvr.network_features set enabled=true where name in ('stars_shop','stars_assortment');
do $$
declare
  a uuid := vvr.resolve_player('33101','Cancel A');
  s uuid := gen_random_uuid();
  sku text := 'bundle-d'||extract(isodow from clock_timestamp() at time zone 'UTC')||'-m';
  o uuid; batch jsonb; r jsonb;
begin
  o:=(public.vvr_assortment_order(a,sku)->>'order')::uuid;
  assert o is not null;
  -- The batch exactly as src/community/analytics.ts sends it after the callback.
  batch:=jsonb_build_array(
   jsonb_build_object('kind','shop_open','session',s,'ago',9,'from','shop'),
   jsonb_build_object('kind','offer_view','session',s,'ago',8,'sku',sku,'from','shop'),
   jsonb_build_object('kind','checkout','session',s,'ago',1,'sku',sku,'order',o::text,'result','cancelled'));
  r:=public.vvr_track(a,batch);
  assert (r->>'stored')::int=3, r::text;
  -- The same batch again (keepalive resend after a lost answer): the checkout is not stored twice.
  r:=public.vvr_track(a,batch);
  assert (select count(*) from vvr.analytics_events where player_id=a and kind='checkout')=1;
  assert (select count(*) from vvr.analytics_events where player_id=a and kind='checkout'
   and data->>'order'=o::text and data->>'result'='cancelled' and data->>'sku'=sku)=1;
  assert (select status from vvr.stars_orders where id=o)='pending';
  assert not exists(select 1 from vvr.shop_deliveries where order_id=o);
end $$;
rollback;
