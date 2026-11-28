-- Red game liabilities and manual reviews. TON custody and verification belong to the shared TON system.
create table vvr.red_controls (
 id boolean primary key default true check(id),
 enabled boolean not null default false,
 withdrawals_enabled boolean not null default false,
 minimum bigint not null default 50000 check(minimum>=30000)
);
insert into vvr.red_controls(id) values(true);
create table vvr.red_wallets (
 player_id uuid primary key references vvr.players(id),
 available bigint not null default 0 check(available>=0),
 held bigint not null default 0 check(held>=0)
);
create table vvr.red_withdrawals (
 id uuid primary key,
 player_id uuid not null references vvr.players(id),
 units bigint not null check(units>0),
 destination text not null,
 wallet_verified_at timestamptz not null,
 status text not null default 'requested' check(status in ('requested','reviewed','rejected')),
 created_at timestamptz not null default clock_timestamp(),
 reviewed_at timestamptz,
 reviewed_by uuid references vvr.players(id)
);
create unique index red_open_withdrawal on vvr.red_withdrawals(player_id) where status in ('requested','reviewed');
create index red_player_history on vvr.red_withdrawals(player_id,created_at desc,id);
create index red_review_queue on vvr.red_withdrawals(status,created_at,id);
create table vvr.red_commands (
 operation uuid primary key,
 actor uuid not null references vvr.players(id),
 command jsonb not null,
 result jsonb not null,
 created_at timestamptz not null default clock_timestamp()
);
alter table vvr.red_controls enable row level security;
alter table vvr.red_wallets enable row level security;
alter table vvr.red_withdrawals enable row level security;
alter table vvr.red_commands enable row level security;
revoke all on vvr.red_controls,vvr.red_wallets,vvr.red_withdrawals,vvr.red_commands
 from public,anon,authenticated,service_role;

create function public.vvr_red_action(p_actor uuid,p_command jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare policy vvr.red_controls; old vvr.red_commands; wallet vvr.red_wallets;
 linked vvr.player_ton_wallets; request vvr.red_withdrawals;
 action text:=p_command->>'kind'; op uuid; request_id uuid; amount bigint;
 review_state text; reply jsonb;
begin
 if p_actor is null or not exists(select from vvr.players where id=p_actor) then
  raise exception 'red_session_required' using errcode='42501';
 end if;
 if action is null or action not in ('state','admin_state','award','request','approve','reject','dispatch','settle') then
  raise exception 'red_invalid_action' using errcode='22023';
 end if;
 if action not in ('state','request') and vvr.require_admin(p_actor)<>'owner' then
  raise exception 'red_owner_required' using errcode='42501';
 end if;
 if action in ('state','admin_state') then
  select * into strict policy from vvr.red_controls where id;
  if action='admin_state' then
   return jsonb_build_object('enabled',policy.enabled,'requestsOpen',policy.withdrawals_enabled,
    'issuance',false,'payouts',false,
    'treasury',public.vvr_treasury(p_actor),
    'liabilities',(select coalesce(sum(w.available::numeric+w.held),0)::text from vvr.red_wallets w),
    'queue',coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at,q.id) from (
     select w.id,w.player_id,w.units::text,w.destination,w.status,w.created_at
     from vvr.red_withdrawals w where w.status in ('requested','reviewed') order by w.created_at,w.id limit 100
    ) q),'[]'::jsonb),
    'journal',coalesce((select jsonb_agg(to_jsonb(j) order by j.created_at desc,j.operation) from (
     select operation,actor,command,result,created_at from vvr.red_commands order by created_at desc,operation limit 50
    ) j),'[]'::jsonb));
  end if;
  if not policy.enabled then return '{"status":"closed"}'; end if;
  select * into wallet from vvr.red_wallets where player_id=p_actor;
  return jsonb_build_object('status','ok','asset','USDT','scale',10000,'minimum',policy.minimum::text,
   'available',coalesce(wallet.available,0)::text,'held',coalesce(wallet.held,0)::text,
   'requestsOpen',policy.withdrawals_enabled,'payouts',false,
   'walletVerified',exists(select from vvr.player_ton_wallets where player_id=p_actor and verified_at is not null),
   'requests',coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id) from (
    select w.id,w.units::text,w.status,w.created_at from vvr.red_withdrawals w
     where w.player_id=p_actor order by w.created_at desc,w.id limit 20
   ) q),'[]'::jsonb));
 end if;

 -- #158 exposes proven wallets and TON income, not reserved USDT or verified outgoing USDT transfers.
 if action='award' then return '{"status":"backing_unavailable"}'; end if;
 if action in ('dispatch','settle') then return '{"status":"verification_unavailable"}'; end if;

 op:=(p_command->>'operation')::uuid;
 if op is null then raise exception 'red_operation_required' using errcode='22023'; end if;
 select * into strict policy from vvr.red_controls where id for update;
 select * into old from vvr.red_commands where operation=op;
 if found then
  if old.actor<>p_actor or old.command<>p_command then raise exception 'red_operation_conflict' using errcode='23505'; end if;
  return old.result;
 end if;
 if not policy.enabled then return '{"status":"closed"}'; end if;
 if action='request' then
  if not policy.withdrawals_enabled then return '{"status":"closed"}'; end if;
  amount:=(p_command->>'units')::bigint;
  if amount is null or amount<policy.minimum or p_command ? 'destination' then
   raise exception 'red_invalid_request' using errcode='22023';
  end if;
  select * into linked from vvr.player_ton_wallets where player_id=p_actor and verified_at is not null for share;
  if not found then return '{"status":"verified_wallet_required"}'; end if;
  if exists(select from vvr.red_withdrawals where player_id=p_actor and status in ('requested','reviewed')) then
   return '{"status":"request_pending"}';
  end if;
  update vvr.red_wallets set available=available-amount,held=held+amount where player_id=p_actor and available>=amount;
  if not found then return '{"status":"insufficient"}'; end if;
  insert into vvr.red_withdrawals(id,player_id,units,destination,wallet_verified_at)
   values(op,p_actor,amount,linked.address,linked.verified_at);
  request_id:=op;
  review_state:='requested';
 else
  request_id:=(p_command->>'request')::uuid;
  select * into request from vvr.red_withdrawals where id=request_id for update;
  if not found then return '{"status":"unknown_request"}'; end if;
  if action='approve' then
   if not policy.withdrawals_enabled then return '{"status":"closed"}'; end if;
   if request.status<>'requested' or request.created_at+interval '14 days'<clock_timestamp() then
    return '{"status":"invalid_transition"}';
   end if;
   perform 1 from vvr.player_ton_wallets where player_id=request.player_id and address=request.destination
    and verified_at=request.wallet_verified_at for share;
   if not found then return '{"status":"wallet_changed"}'; end if;
   review_state:='reviewed';
  else
   if request.status not in ('requested','reviewed') then return '{"status":"invalid_transition"}'; end if;
   update vvr.red_wallets set available=available+request.units,held=held-request.units where player_id=request.player_id;
   if not found then raise exception 'red_missing_balance' using errcode='23514'; end if;
   review_state:='rejected';
  end if;
  update vvr.red_withdrawals set status=review_state,reviewed_at=clock_timestamp(),reviewed_by=p_actor where id=request_id;
 end if;
 reply:=jsonb_build_object('status','ok','request',request_id,'state',review_state,'payouts',false);
 insert into vvr.red_commands(operation,actor,command,result) values(op,p_actor,p_command,reply);
 return reply;
end;
$$;

revoke all on function public.vvr_red_action(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.vvr_red_action(uuid,jsonb) to service_role;
notify pgrst,'reload schema';
