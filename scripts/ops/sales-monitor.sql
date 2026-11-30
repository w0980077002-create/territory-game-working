-- Read-only sales health check for the first 48 hours after the Shop 2.0 launch (2026-11-30 17:30 UTC).
-- Any row with problem<>'' is a delivery or payment defect.
with since as (select timestamptz '2026-11-30 17:00Z' t),
o as (select o.*, b.gift, b.fund from vvr.stars_orders o left join vvr.shop_bundles b on b.sku=o.sku, since where o.created_at>=since.t),
d as (select o.id,o.sku,o.status,o.stars,o.paid_at,m.payload,r.claimed_at,m.expires_at,
  case
   when o.status in ('paid','refunding') and o.sku like 'bundle-%' and o.fund is null and m.id is null then 'paid bundle has no letter'
   when o.status in ('paid','refunding') and o.sku like 'bundle-%' and o.fund is null and m.payload<>o.gift then 'letter differs from catalog'
   when o.status in ('paid','refunding') and o.sku='edition-vip' and (m.id is null or m.payload<>'{"gems":500}') then 'monthly card letter wrong'
   when o.status='refunded' and m.id is not null and r.claimed_at is null and m.expires_at>now() then 'refunded letter still open'
   when (select count(*) from vvr.shop_deliveries x where x.order_id=o.id)>1 then 'duplicate delivery'
   when o.status='pending' and exists(select from vvr.assortment_orders a where a.order_id=o.id and a.checkout_query is not null)
     and o.created_at<now()-interval '30 minutes' then 'checkout approved but no payment after 30 min'
   else '' end problem
 from o left join vvr.shop_deliveries s on s.order_id=o.id left join vvr.admin_mail m on m.id=s.mail_id
  left join vvr.admin_mail_recipients r on r.mail_id=m.id and r.player_id=o.player_id)
select json_build_object(
 'flags',(select json_object_agg(name,enabled) from vvr.network_features where name in ('stars_shop','stars_assortment','rewarded_ads','shipyard_stars','premium_shop','red_rewards')),
 'orders',(select json_object_agg(status,n) from (select status,count(*) n from o group by status) x),
 'paidStars',(select coalesce(sum(stars),0) from o where status in ('paid','refunding')),
 'bySku',(select json_object_agg(sku,n) from (select sku,count(*) n from o where status in ('paid','refunding') group by sku) x),
 'lettersClaimed',(select count(*) from d where claimed_at is not null),
 'lettersWaiting',(select count(*) from d where payload is not null and claimed_at is null),
 'problems',(select coalesce(json_agg(json_build_object('order',id,'sku',sku,'status',status,'problem',problem)),'[]') from d where problem<>''),
 'testOfferActive',(select active from vvr.stars_offers where sku='test-1'),
 'activeOffers',(select count(*) from vvr.stars_offers where active)) report;
