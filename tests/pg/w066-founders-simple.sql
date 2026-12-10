-- S$s FOUNDERS, simple owner flow: search by game name, @username or numeric ID; credit red diamonds with a reason;
-- payment details optional, a payment id still counted once; Telegram @username and avatar kept at login.
begin;
set local plpgsql.check_asserts=on;
do $$
declare
 owner_id uuid:=vvr.resolve_player('42001','Simple owner');
 sigrid uuid:=vvr.resolve_player('42002','Сигрид');
 bjorn uuid:=vvr.resolve_player('42003','Bjorn_50%');
 plain uuid:=vvr.resolve_player('42004','Обычный');
 r jsonb; op uuid:=gen_random_uuid(); entry bigint; wallets_before jsonb;
begin
 delete from vvr.admin_access where role in ('owner','operator');
 insert into vvr.admin_access(player_id,role) values(owner_id,'owner');
 insert into vvr.admin_credentials(player_id,login,password_hash,unlocked_until) values
  (owner_id,'sowner',extensions.crypt('x',extensions.gen_salt('bf',4)),clock_timestamp()+interval '1 hour')
  on conflict (player_id) do update set unlocked_until=excluded.unlocked_until;
 wallets_before:=(select coalesce(jsonb_agg(to_jsonb(w) order by w.player_id,w.resource),'[]') from vvr.wallets w);
 assert not has_function_privilege('anon','public.vvr_login_profile(uuid,text,text)','EXECUTE');
 assert has_function_privilege('service_role','public.vvr_login_profile(uuid,text,text)','EXECUTE');
 assert not has_table_privilege('service_role','vvr.player_telegram','SELECT');

 -- Login keeps the signed @username and avatar and still answers the FOUNDERS state.
 assert public.vvr_login_profile(sigrid,'sigrid_sea','https://t.me/i/userpic/320/sigrid.svg')='{"visible":false}'::jsonb;
 assert public.vvr_login_profile(bjorn,'BjornIronside',null)='{"visible":false}'::jsonb;
 -- Malformed values are not kept: a foreign avatar host, a bad username.
 perform public.vvr_login_profile(plain,'a b','https://evil.example/x.png');
 assert not exists(select from vvr.player_telegram where player_id=plain);
 -- Unchanged values are not rewritten; a removed username is cleared.
 perform public.vvr_login_profile(sigrid,'sigrid_sea','https://t.me/i/userpic/320/sigrid.svg');
 perform public.vvr_login_profile(bjorn,null,null);
 assert not exists(select from vvr.player_telegram where player_id=bjorn);
 perform public.vvr_login_profile(bjorn,'BjornIronside',null);

 -- One search box: numeric ID, @username (start, any case, with or without @), game name (part).
 r:=public.vvr_founders_admin(owner_id,'{"kind":"find","query":"42002"}');
 assert jsonb_array_length(r->'players')=1 and r#>>'{players,0,name}'='Сигрид' and r#>>'{players,0,username}'='sigrid_sea'
  and r#>>'{players,0,photo}'='https://t.me/i/userpic/320/sigrid.svg' and r#>>'{players,0,red}'='0',r::text;
 assert not (r->'players'->0) ? 'rank';
 assert (public.vvr_founders_admin(owner_id,'{"kind":"find","query":"@SIGRID"}')#>>'{players,0,player}')::uuid=sigrid;
 assert (public.vvr_founders_admin(owner_id,'{"kind":"find","query":"bjornir"}')#>>'{players,0,player}')::uuid=bjorn;
 assert (public.vvr_founders_admin(owner_id,'{"kind":"find","query":"сигр"}')#>>'{players,0,player}')::uuid=sigrid;
 -- An @ query looks at usernames only; % and _ are literal.
 assert jsonb_array_length(public.vvr_founders_admin(owner_id,'{"kind":"find","query":"@Сигрид"}')->'players')=0;
 assert (public.vvr_founders_admin(owner_id,'{"kind":"find","query":"50%"}')#>>'{players,0,player}')::uuid=bjorn;
 assert jsonb_array_length(public.vvr_founders_admin(owner_id,'{"kind":"find","query":"5_%"}')->'players')=0;

 -- Simple credit: red diamonds and a reason, nothing else. 1 red = 1 USDT.
 r:=public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',op,'player',sigrid,'red',25,'reason','Поддержка студии'));
 assert r->>'status'='ok' and r->>'red'='25',r::text;
 entry:=(r->>'entry')::bigint;
 assert (select usdt from vvr.founders_ledger where id=entry)=25 and (select currency from vvr.founders_ledger where id=entry) is null;
 assert (select support_usdt from vvr.founders_wallets where player_id=sigrid)=25;
 -- A second tap of the same form (same operation) does nothing new.
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',op,'player',sigrid,'red',25,'reason','Поддержка студии'))->>'status'='repeated';
 assert (select red_cents from vvr.founders_wallets where player_id=sigrid)=2500;
 -- The search shows the new balance; the player now sees it.
 assert public.vvr_founders_admin(owner_id,'{"kind":"find","query":"@sigrid_sea"}')#>>'{players,0,red}'='25';
 assert public.vvr_founders_state(sigrid)='{"visible":true,"red":"25","founder":true,"open":false}'::jsonb;

 -- Optional payment details; a payment id is counted once whatever the currency or letter case.
 r:=public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',gen_random_uuid(),'player',bjorn,'red',10.5,
  'reason','TON support','currency','TON','amount',3,'paymentRef','TxAbC'));
 assert r->>'status'='ok' and r->>'red'='10.5',r::text;
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',gen_random_uuid(),'player',sigrid,'red',10.5,
  'reason','Same payment again','paymentRef','txabc'))->>'status'='duplicate_payment';
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',gen_random_uuid(),'player',sigrid,'red',1,
  'reason','Same payment again','currency','USDT','paymentRef','TXABC'))->>'status'='duplicate_payment';
 -- A payment id without a currency is enough; an amount needs its currency.
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',gen_random_uuid(),'player',sigrid,'red',1,
  'reason','Stars support','paymentRef','stxCharge1'))->>'status'='ok';
 begin perform public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',gen_random_uuid(),'player',sigrid,'red',1,
  'reason','Amount alone','amount',5)); raise exception 'amount without currency';
 exception when invalid_parameter_value then null; end;
 begin perform public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',gen_random_uuid(),'player',sigrid,'red',0,
  'reason','Nothing')); raise exception 'zero credit';
 exception when invalid_parameter_value then null; end;
 begin perform public.vvr_founders_admin(owner_id,jsonb_build_object('kind','credit','operation',gen_random_uuid(),'player',sigrid,'red',5,
  'reason','no')); raise exception 'short reason';
 exception when invalid_parameter_value then null; end;
 -- The ledger itself refuses a manual row without red diamonds = USDT.
 begin insert into vvr.founders_ledger(player_id,kind,red_cents,usdt,reason,actor,operation,balance_after)
  values(sigrid,'manual',100,2,'direct insert',owner_id,gen_random_uuid(),100); raise exception 'ledger accepted usdt<>red';
 exception when check_violation then null; end;

 -- Reversal of a simple credit still works and the history keeps both rows.
 assert public.vvr_founders_admin(owner_id,jsonb_build_object('kind','reverse','operation',gen_random_uuid(),'entry',entry,'reason','Ошибка'))->>'status'='ok';
 assert (select red_cents from vvr.founders_wallets where player_id=sigrid)=100;
 r:=public.vvr_founders_admin(owner_id,'{"kind":"state"}');
 assert jsonb_array_length(r->'journal')=4 and r#>>'{journal,0,username}'='sigrid_sea',r::text;
 assert exists(select from jsonb_array_elements(r->'players') p where p->>'photo'='https://t.me/i/userpic/320/sigrid.svg');
 -- Game wallets untouched.
 assert wallets_before=(select coalesce(jsonb_agg(to_jsonb(w) order by w.player_id,w.resource),'[]') from vvr.wallets w);
 raise notice 'w066-founders-simple: ok';
end;
$$;
rollback;
