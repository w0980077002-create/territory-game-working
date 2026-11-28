begin;
do $$
declare
 owner_id uuid:=vvr.resolve_player('55001','Red economy owner');
 a uuid:=vvr.resolve_player('55002','Fleet A');
 b uuid:=vvr.resolve_player('55003','Fleet B');
 young uuid:=vvr.resolve_player('55004','New account');
 fleet jsonb:='[{"hull":"scout","level":5},{"hull":"scout","level":5},{"hull":"scout","level":5}]';
 yesterday date:=(clock_timestamp() at time zone 'UTC')::date-1;
 r jsonb; op uuid:=gen_random_uuid(); req uuid:=gen_random_uuid();
begin
 insert into vvr.admin_access(player_id,role) values(owner_id,'owner');
 insert into vvr.admin_credentials(player_id,login,password_hash,unlocked_until)
  values(owner_id,'redeco',extensions.crypt('red-eco-pass',extensions.gen_salt('bf',4)),clock_timestamp()+interval '1 hour');
 assert not has_function_privilege('anon','public.vvr_red_report(uuid,jsonb)','execute');
 assert not has_function_privilege('anon','public.vvr_red_settle(uuid,uuid,text,bigint,bigint)','execute');
 update vvr.players set created_at=clock_timestamp()-interval '30 days' where id in (a,b,owner_id);
 insert into vvr.player_ton_wallets(player_id,address,verified_at) values
  (a,'0:'||repeat('a',64),clock_timestamp()),(b,'0:'||repeat('b',64),clock_timestamp()),(young,'0:'||repeat('c',64),clock_timestamp());
 -- One proven wallet cannot collect for two players.
 begin
  insert into vvr.player_ton_wallets(player_id,address,verified_at) values(owner_id,'0:'||repeat('a',64),clock_timestamp());
  raise exception 'shared wallet accepted';
 exception when unique_violation then null;
 end;

 set local role service_role;
 -- Closed: reports are not stored, the estimate is still shown.
 r:=public.vvr_red_report(a,fleet);
 assert r @> '{"status":"ineligible","nominal":414,"open":false}',r::text;
 begin perform public.vvr_red_report(a,'[{"hull":"odin","level":6}]'); raise exception 'level 6 accepted';
 exception when invalid_parameter_value then null; end;
 begin perform public.vvr_red_report(a,fleet||'[{"hull":"odin","level":1}]'); raise exception 'four ships accepted';
 exception when invalid_parameter_value then null; end;
 assert public.vvr_red_spend(a,op,'summon-seal')->>'status'='closed';

 reset role;
 update vvr.red_controls set enabled=true,withdrawals_enabled=true,daily_budget=500 where id;
 update vvr.network_features set enabled=true where name='red_rewards';
 set local role service_role;
 assert public.vvr_red_report(young,fleet)->>'status'='ineligible','accounts younger than 14 days wait';
 assert public.vvr_red_report(a,fleet)->>'nominal'='414';
 assert public.vvr_red_report(b,'[{"hull":"merchant","level":1}]')->>'nominal'='45';
 reset role;
 update vvr.red_reports set day=yesterday;
 set local role service_role;

 -- No fund: nothing is issued, whatever the fleets say.
 r:=public.vvr_red_close_day(owner_id,yesterday);
 assert r @> '{"status":"ok","awarded":"0","players":0}' and (r->>'factor')::numeric=0,r::text;
 assert public.vvr_red_close_day(owner_id,yesterday)->>'awarded'='0','closing twice changes nothing';
 begin perform public.vvr_red_close_day(owner_id,yesterday+1); raise exception 'open day closed';
 exception when invalid_parameter_value then null; end;
 begin perform public.vvr_red_close_day(a,yesterday-1); raise exception 'player closed a day';
 exception when insufficient_privilege then null; end;

 -- A verified deposit funds the next day; the award is scaled to the budget and never exceeds it.
 assert public.vvr_red_deposit(owner_id,repeat('d',64),100000)->>'fund'='100000';
 assert public.vvr_red_deposit(owner_id,repeat('d',64),100000)->>'status'='duplicate';
 reset role;
 insert into vvr.red_reports(player_id,day,nominal,fleet) values(a,yesterday-1,414,fleet),(b,yesterday-1,45,'[]'),(young,yesterday-1,414,fleet);
 set local role service_role;
 r:=public.vvr_red_close_day(owner_id,yesterday-1);
 -- budget 500 / nominal 459 (the young account is excluded) → factor 1.
 assert r @> '{"awarded":"459","players":2}' and (r->>'factor')::numeric=1,r::text;
 reset role;
 assert (select fund from vvr.red_controls)=100000-459;
 update vvr.red_controls set daily_budget=230 where id;
 insert into vvr.red_reports(player_id,day,nominal,fleet) values(a,yesterday-2,414,fleet),(b,yesterday-2,45,'[]');
 set local role service_role;
 r:=public.vvr_red_close_day(owner_id,yesterday-2);
 assert (r->>'awarded')::int<=230 and (r->>'awarded')::int>=228,r::text;
 reset role;
 assert (select sum(available) from vvr.red_wallets where player_id in (a,b))=459+(r->>'awarded')::int;
 assert (select fund from vvr.red_controls)+(select sum(available+held) from vvr.red_wallets)=100000,'obligations + fund = deposits';

 -- Spending returns units to the fund, once per operation.
 set local role service_role;
 r:=public.vvr_red_spend(a,op,'summon-seal');
 assert r->>'status'='insufficient',r::text;
 reset role;
 update vvr.red_wallets set available=available+60000 where player_id=a;
 update vvr.red_controls set fund=fund-60000 where id;
 set local role service_role;
 assert public.vvr_red_spend(a,op,'summon-seal') @> '{"status":"ok","units":1000}';
 assert public.vvr_red_spend(a,op,'summon-seal') @> '{"status":"ok","units":1000}';
 reset role;
 assert (select count(*) from vvr.red_spends where player_id=a)=1;
 assert (select fund from vvr.red_controls)+(select sum(available+held) from vvr.red_wallets)=100000;

 -- Withdrawal: request (existing ledger), approve, then settle once per verified TXID.
 set local role service_role;
 assert public.vvr_red_action(a,jsonb_build_object('kind','request','operation',req,'units','50000'))->>'state'='requested';
 assert public.vvr_red_payout_snapshot(owner_id,req)->>'status'='invalid_transition';
 assert public.vvr_red_action(owner_id,jsonb_build_object('kind','approve','operation',gen_random_uuid(),'request',req))->>'state'='reviewed';
 r:=public.vvr_red_payout_snapshot(owner_id,req);
 assert r @> '{"status":"ok","units":"50000"}' and r->>'destination'='0:'||repeat('a',64) and r ? 'approvedAt',r::text;
 assert public.vvr_red_settle(owner_id,req,repeat('e',64),49999,1)->>'status'='invalid_transition','amount must match';
 assert public.vvr_red_settle(owner_id,req,repeat('e',64),50000,2125551)->>'status'='ok';
 assert public.vvr_red_settle(owner_id,req,repeat('e',64),50000,2125551)->>'status'='ok','repeat is a no-op';
 assert public.vvr_red_settle(owner_id,req,repeat('f',64),50000,1)->>'status'='already_paid';
 reset role;
 assert (select held from vvr.red_wallets where player_id=a)=0;
 assert (select status from vvr.red_withdrawals where id=req)='paid';
 set local role service_role;
 r:=public.vvr_red_admin(owner_id);
 assert r @> '{"enabled":true,"deposits":"100000","paid":"50000"}' and jsonb_array_length(r->'days')=3,r::text;
 begin perform public.vvr_red_admin(a); raise exception 'player read red admin';
 exception when insufficient_privilege then null; end;
end $$;
rollback;
