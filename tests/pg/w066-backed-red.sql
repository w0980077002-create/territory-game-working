begin;
do $$
declare
 owner_id uuid:=vvr.resolve_player('54001','Red owner');
 buyer uuid:=vvr.resolve_player('54002','Red player');
 stranger uuid:=vvr.resolve_player('54003','Red second player');
 request_id uuid:=gen_random_uuid();
 addr text:='0:'||repeat('a',64);
 next_addr text:='0:'||repeat('b',64);
 command jsonb;
 review jsonb;
 audit jsonb;
begin
 insert into vvr.admin_access(player_id,role) values(owner_id,'owner');
 insert into vvr.admin_credentials(player_id,login,password_hash,unlocked_until)
 values(owner_id,'redowner',extensions.crypt('red-pass',extensions.gen_salt('bf',4)),clock_timestamp()+interval '1 hour');
 assert not has_function_privilege('anon','public.vvr_red_action(uuid,jsonb)','execute');
 assert not has_table_privilege('service_role','vvr.red_wallets','update');
 assert public.vvr_red_action(buyer,'{"kind":"state"}') @> '{"status":"closed"}';
 audit:=public.vvr_red_action(owner_id,'{"kind":"admin_state"}');
 assert audit @> '{"enabled":false,"issuance":false,"payouts":false,"liabilities":"0"}' and audit ? 'treasury',audit::text;
 assert to_regprocedure('public.vvr_red_observe(jsonb)') is null;
 assert to_regclass('vvr.red_treasury') is null;
 begin
  perform public.vvr_red_action(buyer,'{"kind":"admin_state"}');
  raise exception 'player read administrator state';
 exception when insufficient_privilege then null;
 end;

 update vvr.red_controls set enabled=true,withdrawals_enabled=true where id;
 -- Test balance only. The draft exposes no writer for new units.
 insert into vvr.red_wallets(player_id,available) values(buyer,80001);
 set local role service_role;
 -- The shared TON income feed can show money without authorizing USDT issuance.
 assert public.vvr_crypto_income(owner_id,'[{"ton":1,"hash":"fixture-red-ton-income"}]')->>'added'='1';
 assert public.vvr_red_action(owner_id,'{"kind":"admin_state"}')->'treasury'->>'cryptoTon'='1';
 assert public.vvr_red_action(owner_id,'{"kind":"award"}')->>'status'='backing_unavailable';
 assert public.vvr_red_action(buyer,'{"kind":"state"}') @> '{"asset":"USDT","scale":10000,"available":"80001","walletVerified":false}';
 command:=jsonb_build_object('kind','request','operation',request_id,'units','50000');
 assert public.vvr_red_action(buyer,command)->>'status'='verified_wallet_required';
 reset role;
 -- A pre-ton_proof link remains unverified.
 insert into vvr.player_ton_wallets(player_id,address) values(buyer,addr);
 set local role service_role;
 assert public.vvr_red_action(buyer,command)->>'status'='verified_wallet_required';
 assert public.vvr_ton_wallet(buyer,'link',addr,true)->>'verified'='true';
 begin
  perform public.vvr_red_action(buyer,command||jsonb_build_object('destination',next_addr));
  raise exception 'client overrode the proven address';
 exception when invalid_parameter_value then null;
 end;
 begin
  perform public.vvr_red_action(buyer,command||'{"units":"49999"}');
  raise exception 'below minimum was accepted';
 exception when invalid_parameter_value then null;
 end;
 assert public.vvr_red_action(buyer,command)->>'state'='requested';
 assert public.vvr_red_action(buyer,command)->>'state'='requested';
 assert public.vvr_red_action(buyer,command||jsonb_build_object('operation',gen_random_uuid()))->>'status'='request_pending';
 assert public.vvr_red_action(stranger,'{"kind":"state"}')->'requests'='[]';
 reset role;
 assert exists(select from vvr.red_withdrawals r where r.id=request_id and r.destination=addr and r.wallet_verified_at is not null);
 set local role service_role;
 assert public.vvr_ton_wallet(buyer,'link',next_addr,true)->>'verified'='true';
 review:=jsonb_build_object('kind','approve','request',request_id,'operation',gen_random_uuid());
 assert public.vvr_red_action(owner_id,review)->>'status'='wallet_changed';
 assert public.vvr_red_action(owner_id,review||'{"kind":"reject"}')->>'state'='rejected';
 assert public.vvr_red_action(buyer,'{"kind":"state"}') @> '{"available":"80001","held":"0"}';

 request_id:=gen_random_uuid();
 assert public.vvr_red_action(buyer,command||jsonb_build_object('operation',request_id))->>'state'='requested';
 review:=jsonb_build_object('kind','approve','request',request_id,'operation',gen_random_uuid());
 assert public.vvr_red_action(owner_id,review)->>'state'='reviewed';
 assert public.vvr_red_action(owner_id,review)->>'state'='reviewed';
 assert public.vvr_red_action(owner_id,review||'{"kind":"dispatch"}')->>'status'='verification_unavailable';
 assert public.vvr_red_action(owner_id,review||'{"kind":"settle","txid":"unverified"}')->>'status'='verification_unavailable';
 assert public.vvr_red_action(buyer,'{"kind":"state"}') @> '{"available":"30001","held":"50000","payouts":false}';
 assert public.vvr_red_action(owner_id,review||jsonb_build_object('kind','reject','operation',gen_random_uuid()))->>'state'='rejected';
 assert public.vvr_red_action(buyer,'{"kind":"state"}') @> '{"available":"80001","held":"0"}';
end $$;
rollback;
