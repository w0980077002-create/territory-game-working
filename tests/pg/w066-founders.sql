-- S$s FOUNDERS: switches, owner-only management, manual and Stars credits, duplicates, refunds, isolation.
begin;
set local plpgsql.check_asserts=on;
do $$
declare
 owner_id uuid:=vvr.resolve_player('41001','Founders owner');
 operator_id uuid:=vvr.resolve_player('41002','Founders operator');
 chosen uuid:=vvr.resolve_player('41003','Founders chosen');
 other uuid:=vvr.resolve_player('41004','Founders other');
 r jsonb; ord uuid; ord2 uuid; op uuid:=gen_random_uuid(); entry bigint; n int;
 wallets_before jsonb; game_red_before jsonb; backed_before jsonb;
begin
 delete from vvr.admin_access where role in ('owner','operator');
 insert into vvr.admin_access(player_id,role) values(owner_id,'owner'),(operator_id,'operator');
 insert into vvr.admin_credentials(player_id,login,password_hash,unlocked_until) values
  (owner_id,'fowner',extensions.crypt('x',extensions.gen_salt('bf',4)),clock_timestamp()+interval '1 hour'),
  (operator_id,'foperator',extensions.crypt('x',extensions.gen_salt('bf',4)),clock_timestamp()+interval '1 hour')
  on conflict (player_id) do update set unlocked_until=excluded.unlocked_until;
 insert into vvr.wallets(player_id,resource,balance) values(chosen,'gold',500),(chosen,'paid_gems',7);
 wallets_before:=(select jsonb_agg(to_jsonb(w) order by w.player_id,w.resource) from vvr.wallets w);
 game_red_before:=(select coalesce(jsonb_agg(to_jsonb(a) order by a.player_id),'[]') from vvr.game_red_accounts a);
 backed_before:=(select coalesce(jsonb_agg(to_jsonb(w) order by w.player_id),'[]') from vvr.red_wallets w);

 -- Only the service role reaches the functions; tables are closed to every API role.
 assert not has_function_privilege('anon','public.vvr_founders_state(uuid)','EXECUTE');
 assert not has_function_privilege('authenticated','public.vvr_founders_admin(uuid,jsonb)','EXECUTE');
 assert not has_table_privilege('service_role','vvr.founders_ledger','INSERT');
 assert has_function_privilege('service_role','public.vvr_founders_state(uuid)','EXECUTE');
 assert has_function_privilege('service_role','public.vvr_founders_admin(uuid,jsonb)','EXECUTE');

 -- Defaults: both switches off. Nobody sees or orders the offer.
 r:=public.vvr_founders_state(chosen);
 assert r->>'offer'='false' and r->>'founder'='false' and r->>'red'='0' and r->'tiers'='[]'::jsonb,r::text;
 assert public.vvr_founders_order(chosen,10)->>'status'='unavailable';
 r:=public.vvr_founders_admin(owner_id,'{"kind":"state"}');
 assert r->>'enabled'='false' and r->>'totalRed'='0' and r->>'totalUsdt'='0' and r->>'starsPerUsdt'='77',r::text;

 -- Management is the owner's: an operator and a plain player are refused.
 begin perform public.vvr_founders_admin(operator_id,'{"kind":"state"}'); raise exception 'operator managed founders';
 exception when insufficient_privilege then null; end;
 begin perform public.vvr_founders_admin(chosen,'{"kind":"global","enabled":true}'); raise exception 'player managed founders';
 exception when insufficient_privilege then null; end;

 -- Personal on, global off: still closed.
 perform public.vvr_founders_admin(owner_id,jsonb_build_object('kind','access','player',chosen,'enabled',true));
 assert public.vvr_founders_state(chosen)->>'offer'='false';
 assert public.vvr_founders_order(chosen,10)->>'status'='unavailable';
 -- Global on, personal off (other player): closed for that player.
 perform public.vvr_founders_admin(owner_id,'{"kind":"global","enabled":true}');
 assert public.vvr_founders_state(other)->>'offer'='false';
 assert public.vvr_founders_order(other,10)->>'status'='unavailable';
 -- Both on: only the chosen player gets the tiers, priced at the owner's Stars rate.
 r:=public.vvr_founders_state(chosen);
 assert r->>'offer'='true' and r->'tiers'->1='{"usdt":10,"stars":770}'::jsonb,r::text;
 assert public.vvr_founders_order(chosen,7)->>'status'='unknown_offer';
 -- Founders tiers never appear in, or sell through, the general shop.
 assert not exists(select from jsonb_array_elements(public.vvr_stars_offers(chosen)->'offers') o where o->>'sku' like 'support-founders-%');
 assert public.vvr_stars_order(chosen,'support-founders-10')->>'status'='unknown_offer';

 -- Manual credit of support received earlier (TON), with the USDT equivalent at that moment.
 r:=public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',op,'player',chosen,'currency','TON',
  'amount',4.5,'usdt',12.34,'paymentRef','ton-tx-abc','reason','Earlier TON support'));
 assert r->>'status'='ok' and r->>'red'='12.34',r::text;
 entry:=(r->>'entry')::bigint;
 -- The same operation again is answered once; the same payment under a new operation is refused.
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',op,'player',chosen,'currency','TON',
  'amount',4.5,'usdt',12.34,'paymentRef','ton-tx-abc','reason','Earlier TON support'))->>'status'='repeated';
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',gen_random_uuid(),'player',other,'currency','TON',
  'amount',4.5,'usdt',12.34,'paymentRef','ton-tx-abc','reason','Same tx again'))->>'status'='duplicate_payment';
 assert (select count(*) from vvr.founders_ledger where payment_ref='ton-tx-abc')=1;
 -- Bad input is rejected.
 begin perform public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',gen_random_uuid(),'player',chosen,
  'currency','BTC','amount',1,'usdt',1,'paymentRef','x','reason','bad coin')); raise exception 'bad currency accepted';
 exception when invalid_parameter_value then null; end;
 begin perform public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',gen_random_uuid(),'player',chosen,
  'currency','USDT','amount',1,'usdt',1,'paymentRef','x','reason','')); raise exception 'empty reason accepted';
 exception when invalid_parameter_value then null; end;

 -- A Stars payment: order → pre-checkout → signed payment credits once and closes the personal permission.
 ord:=(public.vvr_founders_order(chosen,10)->>'order')::uuid;
 ord2:=(public.vvr_founders_order(chosen,5)->>'order')::uuid;
 assert public.vvr_shipyard_precheck(ord,'41003',770,'q1');
 assert not public.vvr_shipyard_precheck(ord,'41003',771,'q1'),'wrong price';
 assert not public.vvr_shipyard_precheck(ord,'41004',770,'q1'),'wrong payer';
 assert public.vvr_stars_paid(ord,'41003',770,'charge-1')->>'status'='ok';
 assert public.vvr_founders_state(chosen)->>'red'='22.34';
 assert public.vvr_founders_state(chosen)->>'offer'='false','permission closes after payment';
 assert not (select enabled from vvr.founders_access where player_id=chosen);
 -- Another invoice issued before the payment is no longer payable.
 assert not public.vvr_shipyard_precheck(ord2,'41003',385,'q2');
 -- The same Telegram charge again: no second credit. Nor can the owner enter it by hand.
 assert public.vvr_stars_paid(ord,'41003',770,'charge-1')->>'status'='duplicate';
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',gen_random_uuid(),'player',chosen,'currency','XTR',
  'amount',770,'usdt',10,'paymentRef','charge-1','reason','Manual Stars'))->>'status'='duplicate_payment';
 assert (select count(*) from vvr.founders_ledger where order_id=ord and kind='stars')=1;
 assert exists(select from vvr.finance_ledger where ref='charge-1' and kind='stars_support');
 -- Stars support gives no gems and no game items.
 assert (select balance from vvr.wallets where player_id=chosen and resource='paid_gems')=7;

 -- Global off: nothing is deleted; the player keeps red diamonds and the status.
 perform public.vvr_founders_admin(owner_id,'{"kind":"global","enabled":false}');
 r:=public.vvr_founders_state(chosen);
 assert r->>'red'='22.34' and r->>'founder'='true' and r->>'offer'='false',r::text;
 r:=public.vvr_founders_admin(owner_id,'{"kind":"state"}');
 assert r->>'totalRed'='22.34' and r->>'totalUsdt'='22.34' and r->>'founders'='1',r::text;

 -- Owner refund of the Stars order (Telegram confirmed): the credit is reversed; history keeps both rows.
 assert public.vvr_stars_refund_begin(owner_id,ord)->>'status'='ok';
 assert public.vvr_stars_refund_finish(owner_id,ord,true)->>'status'='refunded';
 assert public.vvr_founders_state(chosen)->>'red'='12.34';
 assert (select count(*) from vvr.founders_ledger where order_id=ord)=2;
 -- A late Telegram receipt for the same refund changes nothing.
 assert public.vvr_stars_refunded(ord,'41003',770,'charge-1');
 assert (select count(*) from vvr.founders_ledger where order_id=ord)=2;

 -- Corrections keep history; balances never go below zero.
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','correct','operation',gen_random_uuid(),'player',chosen,
  'red',-100,'reason','too much'))->>'status'='insufficient';
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','correct','operation',gen_random_uuid(),'player',chosen,
  'red',-0.34,'reason','Rounding fix'))->>'red'='12';
 -- Reversing the manual credit needs the balance it gave; after a top-up it goes through, once.
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','reverse','operation',gen_random_uuid(),'entry',entry,
  'reason','Refunded TON'))->>'status'='insufficient';
 perform public.vvr_founders_admin(owner_id,jsonb_build_object('kind','correct','operation',gen_random_uuid(),'player',chosen,'red',0.34,'reason','Undo fix'));
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','reverse','operation',gen_random_uuid(),'entry',entry,
  'reason','Refunded TON'))->>'status'='ok';
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','reverse','operation',gen_random_uuid(),'entry',entry,
  'reason','Again'))->>'status'='already_reversed';
 r:=public.vvr_founders_state(chosen);
 assert r->>'red'='0' and r->>'founder'='false',r::text;
 -- The journal sums to the wallet and cannot be edited or deleted.
 assert (select sum(red_cents) from vvr.founders_ledger where player_id=chosen)=(select red_cents from vvr.founders_wallets where player_id=chosen);
 begin update vvr.founders_ledger set red_cents=999999 where player_id=chosen; raise exception 'ledger edited';
 exception when insufficient_privilege then null; end;
 begin delete from vvr.founders_ledger where player_id=chosen; raise exception 'ledger deleted';
 exception when insufficient_privilege then null; end;

 -- Search finds by Telegram id or name.
 r:=public.vvr_founders_admin(owner_id,'{"kind":"find","query":"41004"}');
 assert r->'players'->0->>'name'='Founders other',r::text;
 assert jsonb_array_length(public.vvr_founders_admin(owner_id,'{"kind":"find","query":"Founders"}')->'players')>=4;

 -- Rate changes only new prices; switches are logged.
 perform public.vvr_founders_admin(owner_id,'{"kind":"rate","starsPerUsdt":80}');
 begin perform public.vvr_founders_admin(owner_id,'{"kind":"rate","starsPerUsdt":5}'); raise exception 'bad rate accepted';
 exception when invalid_parameter_value then null; end;
 assert (select count(*) from vvr.admin_actions where kind like 'founders_%')>=4;

 -- Isolation: game wallets, Shipyard rubies and the frozen backed-red ledger are untouched.
 assert (select jsonb_agg(to_jsonb(w) order by w.player_id,w.resource) from vvr.wallets w)=wallets_before;
 assert (select coalesce(jsonb_agg(to_jsonb(a) order by a.player_id),'[]') from vvr.game_red_accounts a)=game_red_before;
 assert (select coalesce(jsonb_agg(to_jsonb(w) order by w.player_id),'[]') from vvr.red_wallets w)=backed_before;
 raise notice 'w066-founders: ok';
end;
$$;
rollback;
