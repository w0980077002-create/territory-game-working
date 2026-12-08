begin;
do $$
declare
  owner_id uuid := vvr.resolve_player('48001','Refund owner');
  buyer uuid := vvr.resolve_player('48002','Refund buyer');
  r jsonb; o uuid;
begin
  insert into vvr.admin_access(player_id,role) values(owner_id,'owner') on conflict do nothing;
  insert into vvr.admin_credentials(player_id,login,password_hash,unlocked_until)
   values(owner_id,'refundowner',extensions.crypt('refund-pass',extensions.gen_salt('bf',4)),clock_timestamp()+interval '1 hour');
  update vvr.network_features set enabled=true where name='stars_shop';
  set local role service_role;
  r:=public.vvr_stars_order(buyer,'gems-100');o:=(r->>'order')::uuid;
  assert public.vvr_stars_paid(o,'48002',(r->>'stars')::int,'receipt-charge')->>'status'='ok';
  assert (public.vvr_stars_offers(buyer)->>'balance')::int>0;
  -- The owner starts a refund; Telegram's answer is lost, so nothing finishes it.
  assert public.vvr_stars_refund_begin(owner_id,o)->>'status'='ok';
  assert (public.vvr_stars_offers(buyer)->>'balance')::int=0,'the gems stay held back while refunding';
  -- A retry is offered only while refunding and only to the owner.
  r:=public.vvr_stars_refund_retry(owner_id,o);assert r->>'status'='ok' and r->>'charge'='receipt-charge' and r->>'telegram'='48002',r::text;
  begin perform public.vvr_stars_refund_retry(buyer,o); raise exception 'player retried a refund';
  exception when insufficient_privilege then null; end;
  -- The signed receipt must match the buyer, charge and amount; then it closes the order once.
  assert not public.vvr_stars_refunded(o,'48001',50,'receipt-charge');
  assert not public.vvr_stars_refunded(o,'48002',50,'other-charge');
  assert public.vvr_stars_refunded(o,'48002',50,'receipt-charge');
  assert public.vvr_stars_refunded(o,'48002',50,'receipt-charge'),'a repeated receipt is accepted without a second entry';
  reset role;
  assert (select status from vvr.stars_orders where id=o)='refunded';
  assert (select count(*) from vvr.finance_ledger where kind='stars_refund' and ref='receipt-charge')=1;
  assert (select balance from vvr.wallets where player_id=buyer and resource='paid_gems')=0,'gems are not returned';
  set local role service_role;
  assert public.vvr_stars_refund_retry(owner_id,o)->>'status'='not_refunding';
  -- A paid order without an owner refund is never closed by a receipt.
  r:=public.vvr_stars_order(buyer,'gems-100');o:=(r->>'order')::uuid;
  perform public.vvr_stars_paid(o,'48002',(r->>'stars')::int,'receipt-charge-2');
  assert not public.vvr_stars_refunded(o,'48002',(r->>'stars')::int,'receipt-charge-2');
end;
$$;
rollback;
