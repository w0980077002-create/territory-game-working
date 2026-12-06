begin;
set local plpgsql.check_asserts=on;
do $$
declare
 player uuid:=vvr.resolve_player('86400','Red test');
 outsider uuid:=vvr.resolve_player('86401','Red outsider');
 cheater uuid:=vvr.resolve_player('86402','Red cheater');
 claim_op uuid:=gen_random_uuid();
 seal_op uuid:=gen_random_uuid();
 r jsonb;
 run uuid;
 gold_before bigint;
begin
 -- Closed feature: an ordinary account stays in the local mode and gets no server account.
 assert public.vvr_game_red(outsider,'state')->>'status'='disabled';
 assert not exists(select from vvr.game_red_accounts where player_id=outsider);

 insert into vvr.test_players(player_id,marked_by) values(player,'qa'),(cheater,'qa');
 insert into vvr.wallets(player_id,resource,balance) values(player,'gold',777),(player,'paid_gems',5);
 perform vvr.snapshot_store(player,0,gen_random_uuid(),'{"redDiamonds":999,"gems":10}');

 -- First contact opens the starter drakkar whatever the device reports: reported levels and
 -- balance are journal evidence only, so a forged save cannot buy a maximum fleet or a balance.
 r:=public.vvr_game_red(player,'state',null,'{"legacyLevels":[5,5,5],"legacyBalance":1234}');
 assert r->>'status'='ok' and r->>'balance'='0' and r->'levels'='[1]'::jsonb and r->>'rate'='1',r::text;
 assert (select imported_legacy from vvr.game_red_accounts where player_id=player)=1234;
 assert (select detail->>'legacyBalanceReported' from vvr.game_red_journal where player_id=player and kind='open')='1234';
 assert (select detail->'legacyLevelsReported' from vvr.game_red_journal where player_id=player and kind='open')='[5,5,5]'::jsonb;
 r:=public.vvr_game_red(cheater,'state',null,'{"legacyLevels":[5,5,9],"legacyBalance":"lots"}');
 assert r->'levels'='[1]'::jsonb and r->>'rate'='1';
 assert (select detail->'legacyLevelsReported' from vvr.game_red_journal where player_id=cheater and kind='open')='null'::jsonb;
 r:=public.vvr_game_red(cheater,'state',null,'{"legacyLevels":[5,5,5]}');
 assert r->'levels'='[1]'::jsonb,'levels are fixed after opening';
 -- Test fixture for production rates: an owner-set fleet (as SQL would set it after checking evidence).
 update vvr.game_red_accounts set levels='{3,2}' where player_id=player;

 -- Writes need an operation id; unknown actions are rejected.
 begin perform public.vvr_game_red(player,'claim'); raise exception 'expected operation_required';
 exception when invalid_parameter_value then null; end;
 begin perform public.vvr_game_red(player,'mint',gen_random_uuid()); raise exception 'expected invalid_action';
 exception when invalid_parameter_value then null; end;

 -- Nothing produced yet.
 assert public.vvr_game_red(player,'claim',gen_random_uuid())->>'result'='nothing';
 -- Two hours at 5 per hour: exactly 10, the fraction stays on the ships.
 update vvr.game_red_accounts set last_at=statement_timestamp()-interval '2 hours 6 minutes',stored=0 where player_id=player;
 r:=public.vvr_game_red(player,'claim',claim_op);
 assert r->>'result'='ok' and r->>'balance'='10' and r#>>'{operation,delta}'='10',r::text;
 assert (select stored from vvr.game_red_accounts where player_id=player) between 0.49 and 0.51;
 -- Retried request: same answer, no second credit.
 r:=public.vvr_game_red(player,'claim',claim_op);
 assert r->>'balance'='10' and r#>>'{operation,repeated}'='true';
 assert (select count(*) from vvr.game_red_journal where player_id=player and kind='claim')=1;

 -- Twelve-hour cap: 100 hours away still gives 60.
 update vvr.game_red_accounts set last_at=statement_timestamp()-interval '100 hours',stored=0 where player_id=player;
 r:=public.vvr_game_red(player,'claim',gen_random_uuid());
 assert r->>'balance'='70' and r#>>'{operation,delta}'='60',r::text;

 -- Seal trade: insufficient balance changes nothing, a valid trade debits once.
 assert public.vvr_game_red(player,'seal',gen_random_uuid(),'{"count":4}')->>'result'='insufficient';
 r:=public.vvr_game_red(player,'seal',seal_op,'{"count":3}');
 assert r->>'result'='ok' and r->>'balance'='10' and r#>>'{operation,detail,seals}'='3';
 assert public.vvr_game_red(player,'seal',seal_op,'{"count":3}')->>'balance'='10';
 begin perform public.vvr_game_red(player,'claim',seal_op); raise exception 'expected operation conflict';
 exception when unique_violation then null; end;
 begin perform public.vvr_game_red(player,'seal',gen_random_uuid(),'{"count":0}'); raise exception 'expected invalid count';
 exception when invalid_parameter_value then null; end;
 begin perform public.vvr_game_red(player,'seal',gen_random_uuid(),'{"count":1.5}'); raise exception 'expected invalid count';
 exception when invalid_parameter_value then null; end;
 begin perform public.vvr_game_red(player,'seal',gen_random_uuid(),'{"count":51}'); raise exception 'expected invalid count';
 exception when invalid_parameter_value then null; end;
 begin perform public.vvr_game_red(player,'seal',gen_random_uuid(),'{"count":"2"}'); raise exception 'expected invalid count';
 exception when invalid_parameter_value then null; end;

 -- The journal explains the balance exactly.
 assert (select sum(delta) from vvr.game_red_journal where player_id=player)=10;
 assert (select balance_after from vvr.game_red_journal where player_id=player order by id desc limit 1)=10;
 -- Other currencies and the device snapshot are untouched.
 assert (select balance from vvr.wallets where player_id=player and resource='gold')=777;
 assert (select balance from vvr.wallets where player_id=player and resource='paid_gems')=5;
 assert not exists(select from vvr.wallets where player_id=player and resource not in ('gold','paid_gems'));

 -- Opening the feature lets an ordinary account in.
 update vvr.network_features set enabled=true where name='shipyard_red';
 assert public.vvr_game_red(outsider,'state')->>'status'='ok';
 update vvr.network_features set enabled=false where name='shipyard_red';

 -- ── Reset: preview, guarded apply, restore ──
 insert into vvr.red_wallets(player_id,available,held) values(outsider,500,0)
  on conflict (player_id) do update set available=500,held=0;
 update vvr.game_red_accounts set stored=3.25 where player_id=cheater;
 gold_before:=(select sum(balance) from vvr.wallets);
 r:=vvr.red_reset_preview('QA reset');
 run:=(r->>'run')::uuid;
 assert (r#>>'{preview,gameBalance}')::bigint>=10 and (r#>>'{preview,backedAvailable}')::bigint>=500,r::text;
 assert r#>'{preview,byOrigin,test}' is not null;
 -- A second preview while one is open is refused.
 begin perform vvr.red_reset_preview('again'); raise exception 'expected one open run';
 exception when unique_violation then null; end;
 -- Preview changes nothing; apply needs the exact confirmation.
 assert (select balance from vvr.game_red_accounts where player_id=player)=10;
 begin perform vvr.red_reset_apply(run,'yes'); raise exception 'expected confirmation';
 exception when invalid_parameter_value then null; end;
 -- Held withdrawals block the reset.
 update vvr.red_wallets set held=1 where player_id=outsider;
 begin perform vvr.red_reset_apply(run,'RESET '||run); raise exception 'expected held guard';
 exception when invalid_parameter_value then null; end;
 update vvr.red_wallets set held=0 where player_id=outsider;

 r:=vvr.red_reset_apply(run,'RESET '||run);
 assert r->>'status'='applied',r::text;
 assert not exists(select from vvr.game_red_accounts where balance>0 or stored>0);
 assert (select available from vvr.red_wallets where player_id=outsider)=0;
 assert (select game_balance from vvr.red_reset_backup where run_id=run and player_id=player)=10;
 assert (select game_stored from vvr.red_reset_backup where run_id=run and player_id=cheater)=3.25;
 assert (select delta from vvr.game_red_journal where player_id=player and kind='reset')=-10;
 assert (select sum(balance) from vvr.wallets)=gold_before,'other currencies untouched';
 assert public.vvr_game_red(player,'state')#>'{reset,applied}' ? run::text;
 begin perform vvr.red_reset_apply(run,'RESET '||run); raise exception 'expected single apply';
 exception when invalid_parameter_value then null; end;

 -- Reds earned after the reset are kept by the restore.
 update vvr.game_red_accounts set last_at=statement_timestamp()-interval '1 hour 1 minute' where player_id=player;
 assert public.vvr_game_red(player,'claim',gen_random_uuid())->>'balance'='5';
 begin perform vvr.red_reset_restore(run,'RESET '||run); raise exception 'expected restore confirmation';
 exception when invalid_parameter_value then null; end;
 r:=vvr.red_reset_restore(run,'RESTORE '||run);
 assert r->>'status'='restored';
 assert (select balance from vvr.game_red_accounts where player_id=player)=15;
 assert (select stored from vvr.game_red_accounts where player_id=cheater)>=3.25;
 assert (select available from vvr.red_wallets where player_id=outsider)=500;
 assert (select sum(delta) from vvr.game_red_journal where player_id=player)=15;
 assert public.vvr_game_red(player,'state')#>'{reset,restored}' ? run::text;
 begin perform vvr.red_reset_restore(run,'RESTORE '||run); raise exception 'expected single restore';
 exception when invalid_parameter_value then null; end;
 assert (select sum(balance) from vvr.wallets)=gold_before;

 -- The service role reaches only the player function; reset functions stay with the owner.
 assert has_function_privilege('service_role','public.vvr_game_red(uuid,text,uuid,jsonb)','execute');
 assert not has_function_privilege('service_role','vvr.red_reset_apply(uuid,text)','execute');
 assert not has_function_privilege('service_role','vvr.red_reset_preview(text)','execute');
 assert not has_table_privilege('service_role','vvr.game_red_accounts','select');
end;
$$;
rollback;
