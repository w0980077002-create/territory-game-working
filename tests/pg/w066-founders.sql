-- S$s FOUNDERS: switches, owner-only management, manual credits, duplicates, reversals, corrections, isolation.
-- No payments here: nothing sells, invoices or touches the Stars shop.
begin;
set local plpgsql.check_asserts=on;
do $$
declare
 owner_id uuid:=vvr.resolve_player('41001','Founders owner');
 operator_id uuid:=vvr.resolve_player('41002','Founders operator');
 chosen uuid:=vvr.resolve_player('41003','Founders chosen');
 other uuid:=vvr.resolve_player('41004','Founders other');
 r jsonb; op uuid:=gen_random_uuid(); entry bigint;
 wallets_before jsonb; game_red_before jsonb; backed_before jsonb; offers_before jsonb; orders_before bigint;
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
 offers_before:=(select jsonb_agg(to_jsonb(o) order by o.sku) from vvr.stars_offers o);
 orders_before:=(select count(*) from vvr.stars_orders);

 -- No purchase path exists: no Stars offers, no order function.
 assert not exists(select from vvr.stars_offers where sku like '%founders%');
 assert to_regprocedure('public.vvr_founders_order(uuid,integer)') is null;
 -- Only the service role reaches the functions; tables are closed to every API role.
 assert not has_function_privilege('anon','public.vvr_founders_state(uuid)','EXECUTE');
 assert not has_function_privilege('authenticated','public.vvr_founders_admin(uuid,jsonb)','EXECUTE');
 assert not has_table_privilege('service_role','vvr.founders_ledger','INSERT');
 assert has_function_privilege('service_role','public.vvr_founders_state(uuid)','EXECUTE');
 assert has_function_privilege('service_role','public.vvr_founders_admin(uuid,jsonb)','EXECUTE');

 -- Defaults: both switches off. A player without red diamonds sees nothing.
 assert public.vvr_founders_state(chosen)='{"visible":false}'::jsonb;
 r:=public.vvr_founders_admin(owner_id,'{"kind":"state"}');
 assert r->>'enabled'='false' and r->>'totalRed'='0' and r->>'totalUsdt'='0',r::text;

 -- Management is the owner's: an operator and a plain player are refused.
 begin perform public.vvr_founders_admin(operator_id,'{"kind":"state"}'); raise exception 'operator managed founders';
 exception when insufficient_privilege then null; end;
 begin perform public.vvr_founders_admin(chosen,'{"kind":"global","enabled":true}'); raise exception 'player managed founders';
 exception when insufficient_privilege then null; end;
 begin perform public.vvr_founders_admin(owner_id,'{"kind":"rate","starsPerUsdt":80}'); raise exception 'rate exists';
 exception when invalid_parameter_value then null; end;

 -- Manual credit of confirmed USDT support (1 USDT = 1 red diamond); works while the system is off.
 r:=public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',op,'player',chosen,
  'usdt',12.34,'paymentRef','usdt-tx-abc','reason','Earlier USDT support'));
 assert r->>'status'='ok' and r->>'red'='12.34',r::text;
 entry:=(r->>'entry')::bigint;
 assert (select currency='USDT' and amount=12.34 and usdt=12.34 from vvr.founders_ledger where id=entry);
 -- Credited red diamonds are always shown to their owner, switches off or not; new support stays closed.
 assert public.vvr_founders_state(chosen)='{"visible":true,"red":"12.34","founder":true,"open":false}'::jsonb;
 assert public.vvr_founders_state(other)='{"visible":false}'::jsonb;
 -- The same operation again is answered once; the same TXID under a new operation is refused.
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',op,'player',chosen,
  'usdt',12.34,'paymentRef','usdt-tx-abc','reason','Earlier USDT support'))->>'status'='repeated';
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',gen_random_uuid(),'player',other,
  'usdt',12.34,'paymentRef','usdt-tx-abc','reason','Same tx again'))->>'status'='duplicate_payment';
 assert (select count(*) from vvr.founders_ledger where payment_ref='usdt-tx-abc')=1;
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',gen_random_uuid(),'player',chosen,
  'usdt',10,'paymentRef','usdt-tx-2','reason','Second USDT support'))->>'red'='22.34';
 -- USDT only: Stars, TON or any other currency is refused; so is an empty reason.
 begin perform public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',gen_random_uuid(),'player',chosen,
  'currency','XTR','amount',770,'usdt',10,'paymentRef','charge-1','reason','Stars support')); raise exception 'Stars accepted';
 exception when invalid_parameter_value then null; end;
 begin perform public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',gen_random_uuid(),'player',chosen,
  'currency','TON','amount',1,'usdt',1,'paymentRef','x','reason','TON support')); raise exception 'TON accepted';
 exception when invalid_parameter_value then null; end;
 begin perform public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',gen_random_uuid(),'player',chosen,
  'usdt',1,'paymentRef','x','reason','')); raise exception 'empty reason accepted';
 exception when invalid_parameter_value then null; end;
 -- The ledger itself holds manual rows in USDT only.
 begin insert into vvr.founders_ledger(player_id,kind,red_cents,usdt,currency,amount,payment_ref,reason,actor,operation,balance_after)
  values(chosen,'manual',100,1,'XTR',77,'direct','direct insert',owner_id,gen_random_uuid(),100); raise exception 'ledger accepted Stars';
 exception when check_violation then null; end;

 -- Personal on, global off: new support closed; the balance still shows.
 perform public.vvr_founders_admin(owner_id,jsonb_build_object('kind','access','player',chosen,'enabled',true));
 assert public.vvr_founders_state(chosen)='{"visible":true,"red":"22.34","founder":true,"open":false}'::jsonb;
 -- Global on, personal off: closed for that player, who has no balance and so sees nothing.
 perform public.vvr_founders_admin(owner_id,'{"kind":"global","enabled":true}');
 assert public.vvr_founders_state(other)='{"visible":false}'::jsonb;
 -- Both on: new support open for the chosen player only.
 assert public.vvr_founders_state(chosen)='{"visible":true,"red":"22.34","founder":true,"open":true}'::jsonb;
 -- A player with permission but no credit yet sees the section (status, zero balance, support open).
 perform public.vvr_founders_admin(owner_id,jsonb_build_object('kind','access','player',other,'enabled',true));
 assert public.vvr_founders_state(other)='{"visible":true,"red":"0","founder":false,"open":true}'::jsonb;
 perform public.vvr_founders_admin(owner_id,jsonb_build_object('kind','access','player',other,'enabled',false));
 assert public.vvr_founders_state(other)='{"visible":false}'::jsonb;
 r:=public.vvr_founders_admin(owner_id,'{"kind":"state"}');
 assert r->>'totalRed'='22.34' and r->>'totalUsdt'='22.34' and r->>'founders'='1',r::text;

 -- Global off: nothing is deleted and the balance stays visible; only new support closes.
 perform public.vvr_founders_admin(owner_id,'{"kind":"global","enabled":false}');
 assert public.vvr_founders_state(chosen)='{"visible":true,"red":"22.34","founder":true,"open":false}'::jsonb;
 assert (select red_cents from vvr.founders_wallets where player_id=chosen)=2234;
 perform public.vvr_founders_admin(owner_id,'{"kind":"global","enabled":true}');
 assert public.vvr_founders_state(chosen)->>'red'='22.34';

 -- Corrections keep history; balances never go below zero.
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','correct','operation',gen_random_uuid(),'player',chosen,
  'red',-100,'reason','too much'))->>'status'='insufficient';
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','correct','operation',gen_random_uuid(),'player',chosen,
  'red',-10.34,'reason','Fix'))->>'red'='12';
 -- Reversing the first credit needs the balance it gave; after a top-up it goes through, once.
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','reverse','operation',gen_random_uuid(),'entry',entry,
  'reason','Refunded USDT'))->>'status'='insufficient';
 perform public.vvr_founders_admin(owner_id,jsonb_build_object('kind','correct','operation',gen_random_uuid(),'player',chosen,'red',0.34,'reason','Undo fix'));
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','reverse','operation',gen_random_uuid(),'entry',entry,
  'reason','Refunded USDT'))->>'status'='ok';
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','reverse','operation',gen_random_uuid(),'entry',entry,
  'reason','Again'))->>'status'='already_reversed';
 r:=public.vvr_founders_state(chosen);
 assert r->>'red'='0' and r->>'founder'='false',r::text;
 assert (select support_usdt from vvr.founders_wallets where player_id=chosen)=10,'support keeps the second USDT entry';
 -- The journal sums to the wallet and cannot be edited or deleted.
 assert (select sum(red_cents) from vvr.founders_ledger where player_id=chosen)=(select red_cents from vvr.founders_wallets where player_id=chosen);
 assert (select count(*) from vvr.founders_ledger where player_id=chosen)=5;
 begin update vvr.founders_ledger set red_cents=999999 where player_id=chosen; raise exception 'ledger edited';
 exception when insufficient_privilege then null; end;
 begin delete from vvr.founders_ledger where player_id=chosen; raise exception 'ledger deleted';
 exception when insufficient_privilege then null; end;

 -- Search finds by Telegram id or name.
 r:=public.vvr_founders_admin(owner_id,'{"kind":"find","query":"41004"}');
 assert r->'players'->0->>'name'='Founders other',r::text;
 assert jsonb_array_length(public.vvr_founders_admin(owner_id,'{"kind":"find","query":"Founders"}')->'players')>=4;
 -- Switches are logged.
 assert (select count(*) from vvr.admin_actions where kind like 'founders_%')>=4;

 -- Isolation: game wallets, Shipyard rubies, the frozen backed-red ledger and the Stars shop are untouched.
 assert (select jsonb_agg(to_jsonb(w) order by w.player_id,w.resource) from vvr.wallets w)=wallets_before;
 assert (select coalesce(jsonb_agg(to_jsonb(a) order by a.player_id),'[]') from vvr.game_red_accounts a)=game_red_before;
 assert (select coalesce(jsonb_agg(to_jsonb(w) order by w.player_id),'[]') from vvr.red_wallets w)=backed_before;
 assert (select jsonb_agg(to_jsonb(o) order by o.sku) from vvr.stars_offers o)=offers_before;
 assert (select count(*) from vvr.stars_orders)=orders_before;
 raise notice 'w066-founders: ok';
end;
$$;
rollback;
