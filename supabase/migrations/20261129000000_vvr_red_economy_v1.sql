-- Red diamonds 1.0 (docs/economy/red-diamonds-1.0.md). Ships give a share of a daily, fund-limited distribution;
-- nothing is issued without backed fund, and payouts/deposits close only on an on-chain check done by the
-- Edge function (_shared/tonPayout.ts). Everything stays closed: red_controls.enabled and red_rewards are false.
insert into vvr.network_features(name,enabled) values ('red_rewards',false) on conflict do nothing;

-- One proven wallet per player and one player per proven wallet: payouts from many accounts cannot pool.
create unique index player_ton_wallets_verified_address on vvr.player_ton_wallets(address) where verified_at is not null;

alter table vvr.red_controls
 add column fund bigint not null default 0 check(fund>=0),
 add column daily_budget bigint not null default 0 check(daily_budget between 0 and 100000000),
 add column min_account_days integer not null default 14 check(min_account_days between 0 and 365);
alter table vvr.red_withdrawals drop constraint red_withdrawals_status_check,
 add constraint red_withdrawals_status_check check(status in ('requested','reviewed','rejected','paid')),
 add column txid text unique check(txid ~ '^[0-9a-f]{64}$'),
 add column paid_at timestamptz,
 add column fee_nanotons bigint check(fee_nanotons>=0);

-- Nominal share in units (0.0001 red) per day; paid hulls are not part of the table.
create table vvr.red_rates (
 hull text not null check(hull in ('scout','merchant','warship','dragon','odin')),
 level integer not null check(level between 1 and 5),
 units_per_day integer not null check(units_per_day between 1 and 1000),
 primary key(hull,level)
);
insert into vvr.red_rates values
 ('scout',1,55),('scout',2,72),('scout',3,91),('scout',4,113),('scout',5,138),
 ('warship',1,52),('warship',2,68),('warship',3,86),('warship',4,107),('warship',5,130),
 ('dragon',1,48),('dragon',2,62),('dragon',3,79),('dragon',4,98),('dragon',5,120),
 ('odin',1,47),('odin',2,61),('odin',3,78),('odin',4,96),('odin',5,118),
 ('merchant',1,45),('merchant',2,59),('merchant',3,74),('merchant',4,92),('merchant',5,113);
create table vvr.red_reports (
 player_id uuid not null references vvr.players(id),
 day date not null,
 nominal integer not null check(nominal between 0 and 414),
 fleet jsonb not null,
 reported_at timestamptz not null default clock_timestamp(),
 primary key(player_id,day)
);
create table vvr.red_epochs (
 day date primary key,
 budget bigint not null,
 nominal bigint not null,
 factor numeric not null check(factor between 0 and 1),
 awarded bigint not null,
 players integer not null,
 closed_by uuid not null references vvr.players(id),
 closed_at timestamptz not null default clock_timestamp()
);
create table vvr.red_awards (
 player_id uuid not null references vvr.players(id),
 day date not null references vvr.red_epochs(day),
 units bigint not null check(units>0),
 primary key(player_id,day)
);
create table vvr.red_catalog (
 sku text primary key check(sku ~ '^[a-z0-9-]{1,32}$'),
 units integer not null check(units>0),
 active boolean not null default true
);
-- Price = gem price × 0.0050 (one red = 200 gems at the best Stars tier).
insert into vvr.red_catalog(sku,units) values
 ('region-supplies',400),('blacksmith-coins',600),('relic-shards',750),('summon-seal',1000),('squad-rations',1350);
create table vvr.red_spends (
 operation uuid primary key,
 player_id uuid not null references vvr.players(id),
 sku text not null references vvr.red_catalog(sku),
 units integer not null,
 at timestamptz not null default clock_timestamp()
);
create table vvr.red_deposits (
 txid text primary key check(txid ~ '^[0-9a-f]{64}$'),
 units bigint not null check(units>0),
 recorded_by uuid not null references vvr.players(id),
 at timestamptz not null default clock_timestamp()
);
alter table vvr.red_rates enable row level security;
alter table vvr.red_reports enable row level security;
alter table vvr.red_epochs enable row level security;
alter table vvr.red_awards enable row level security;
alter table vvr.red_catalog enable row level security;
alter table vvr.red_spends enable row level security;
alter table vvr.red_deposits enable row level security;
revoke all on vvr.red_rates,vvr.red_reports,vvr.red_epochs,vvr.red_awards,vvr.red_catalog,vvr.red_spends,vvr.red_deposits
 from public,anon,authenticated,service_role;

/** Who takes part in the distribution: proven unique wallet, account age, no network ban, rewards open. */
create function vvr.red_eligible(p_player uuid)
returns boolean language sql stable set search_path=pg_catalog as $$
 select (select enabled from vvr.red_controls where id) and vvr.network_allowed(p_player,'red_rewards')
  and exists(select from vvr.player_ton_wallets where player_id=p_player and verified_at is not null)
  and exists(select from vvr.players where id=p_player
   and created_at<=clock_timestamp()-make_interval(days=>(select min_account_days from vvr.red_controls where id)))
  and not exists(select from vvr.network_sanctions s where s.player_id=p_player and s.kind='network_ban'
   and (s.expires_at is null or s.expires_at>clock_timestamp()))
$$;
revoke all on function vvr.red_eligible(uuid) from public,anon,authenticated,service_role;

/** Nominal of a reported fleet: up to 3 free hulls, levels 1..5. Null when the shape is invalid. */
create function vvr.red_nominal(p_fleet jsonb)
returns integer language sql stable set search_path=pg_catalog as $$
 select case when jsonb_typeof(p_fleet)='array' and jsonb_array_length(p_fleet)<=3
  and not exists(select from jsonb_array_elements(p_fleet) e where jsonb_typeof(e)<>'object'
    or not exists(select from vvr.red_rates r where r.hull=e->>'hull' and r.level::text=e->>'level'))
  then (select coalesce(sum(r.units_per_day),0)::integer from jsonb_array_elements(p_fleet) e
    join vvr.red_rates r on r.hull=e->>'hull' and r.level::text=e->>'level') end
$$;
revoke all on function vvr.red_nominal(jsonb) from public,anon,authenticated,service_role;

/** Player: report today's fleet and read the estimate. Reports are kept only while the reward is open. */
create function public.vvr_red_report(p_player uuid,p_fleet jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare nominal integer:=vvr.red_nominal(p_fleet); last vvr.red_epochs;
begin
 if nominal is null then raise exception 'red_invalid_fleet' using errcode='22023'; end if;
 select * into last from vvr.red_epochs order by day desc limit 1;
 if not vvr.red_eligible(p_player) then
  return jsonb_build_object('status','ineligible','nominal',nominal,'factor',last.factor,
   'walletVerified',exists(select from vvr.player_ton_wallets where player_id=p_player and verified_at is not null),
   'open',(select enabled from vvr.red_controls where id) and vvr.network_allowed(p_player,'red_rewards'));
 end if;
 insert into vvr.red_reports(player_id,day,nominal,fleet) values(p_player,(clock_timestamp() at time zone 'UTC')::date,nominal,p_fleet)
  on conflict(player_id,day) do update set nominal=excluded.nominal,fleet=excluded.fleet,reported_at=clock_timestamp();
 return jsonb_build_object('status','ok','nominal',nominal,'factor',last.factor,'lastDay',last.day,
  'estimate',floor(nominal*coalesce(last.factor,1)));
end;
$$;

/** Owner: close one finished UTC day. Idempotent; the award never exceeds min(daily budget, fund). */
create function public.vvr_red_close_day(p_actor uuid,p_day date)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare policy vvr.red_controls; epoch vvr.red_epochs; budget bigint; total bigint; k numeric; given bigint:=0; n integer:=0; r record; units bigint;
begin
 if vvr.require_admin(p_actor)<>'owner' then raise exception 'red_owner_required' using errcode='42501'; end if;
 if p_day is null or p_day>=(clock_timestamp() at time zone 'UTC')::date then raise exception 'red_day_open' using errcode='22023'; end if;
 select * into strict policy from vvr.red_controls where id for update;
 select * into epoch from vvr.red_epochs where day=p_day;
 if found then return jsonb_build_object('status','ok','day',epoch.day,'factor',epoch.factor,'awarded',epoch.awarded::text,'players',epoch.players); end if;
 if not policy.enabled then return '{"status":"closed"}'; end if;
 budget:=least(policy.daily_budget,policy.fund);
 select coalesce(sum(nominal),0) into total from vvr.red_reports where day=p_day and vvr.red_eligible(player_id);
 k:=case when total=0 then 0 else least(1,budget::numeric/total) end;
 insert into vvr.red_epochs(day,budget,nominal,factor,awarded,players,closed_by) values(p_day,budget,total,k,0,0,p_actor);
 for r in select player_id,nominal from vvr.red_reports where day=p_day and vvr.red_eligible(player_id) order by player_id loop
  units:=floor(r.nominal*k);
  continue when units<=0;
  insert into vvr.red_awards(player_id,day,units) values(r.player_id,p_day,units);
  insert into vvr.red_wallets(player_id,available) values(r.player_id,units)
   on conflict(player_id) do update set available=vvr.red_wallets.available+excluded.available;
  given:=given+units;n:=n+1;
 end loop;
 update vvr.red_controls set fund=fund-given where id;
 update vvr.red_epochs set awarded=given,players=n where day=p_day;
 return jsonb_build_object('status','ok','day',p_day,'factor',k,'awarded',given::text,'players',n);
end;
$$;

/** Player: buy a catalog item with red; the units return to the fund. Idempotent by operation. */
create function public.vvr_red_spend(p_player uuid,p_operation uuid,p_sku text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare item vvr.red_catalog; done vvr.red_spends;
begin
 if p_operation is null then raise exception 'red_operation_required' using errcode='22023'; end if;
 select * into done from vvr.red_spends where operation=p_operation;
 if found then
  if done.player_id<>p_player or done.sku<>p_sku then raise exception 'red_operation_conflict' using errcode='23505'; end if;
  return jsonb_build_object('status','ok','operation',done.operation,'sku',done.sku,'units',done.units);
 end if;
 if not (select enabled from vvr.red_controls where id) then return '{"status":"closed"}'; end if;
 select * into item from vvr.red_catalog where sku=p_sku and active;
 if not found then return '{"status":"unknown_offer"}'; end if;
 perform 1 from vvr.red_controls where id for update;
 update vvr.red_wallets set available=available-item.units where player_id=p_player and available>=item.units;
 if not found then return '{"status":"insufficient"}'; end if;
 update vvr.red_controls set fund=fund+item.units where id;
 insert into vvr.red_spends(operation,player_id,sku,units) values(p_operation,p_player,item.sku,item.units);
 return jsonb_build_object('status','ok','operation',p_operation,'sku',item.sku,'units',item.units);
end;
$$;

/** Owner: the frozen parameters the Edge function checks a payout TXID against. */
create function public.vvr_red_payout_snapshot(p_actor uuid,p_request uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare w vvr.red_withdrawals;
begin
 if vvr.require_admin(p_actor)<>'owner' then raise exception 'red_owner_required' using errcode='42501'; end if;
 select * into w from vvr.red_withdrawals where id=p_request;
 if not found then return '{"status":"unknown_request"}'; end if;
 if w.status<>'reviewed' then return jsonb_build_object('status','invalid_transition','current',w.status,'txid',w.txid); end if;
 return jsonb_build_object('status','ok','request',w.id,'destination',w.destination,'units',w.units::text,'approvedAt',w.reviewed_at,
  'treasury',(select value from vvr.finance_settings where key='treasury_ton'));
end;
$$;

/** Service only, after verifyUsdtPayout returned ok: closes the hold once per TXID. */
create function public.vvr_red_settle(p_actor uuid,p_request uuid,p_txid text,p_units bigint,p_fee bigint)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare w vvr.red_withdrawals;
begin
 if vvr.require_admin(p_actor)<>'owner' then raise exception 'red_owner_required' using errcode='42501'; end if;
 select * into w from vvr.red_withdrawals where id=p_request for update;
 if not found then return '{"status":"unknown_request"}'; end if;
 if w.status='paid' then return jsonb_build_object('status',case when w.txid=p_txid then 'ok' else 'already_paid' end,'txid',w.txid); end if;
 if w.status<>'reviewed' or w.units<>p_units then return '{"status":"invalid_transition"}'; end if;
 begin
  update vvr.red_withdrawals set status='paid',txid=p_txid,paid_at=clock_timestamp(),fee_nanotons=p_fee where id=p_request;
 exception when unique_violation then return '{"status":"txid_used"}';
 end;
 update vvr.red_wallets set held=held-w.units where player_id=w.player_id and held>=w.units;
 if not found then raise exception 'red_missing_hold' using errcode='23514'; end if;
 return jsonb_build_object('status','ok','txid',p_txid);
end;
$$;

/** Service only, after a verified incoming USDT transfer to the treasury: adds backed fund once per TXID. */
create function public.vvr_red_deposit(p_actor uuid,p_txid text,p_units bigint)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
 if vvr.require_admin(p_actor)<>'owner' then raise exception 'red_owner_required' using errcode='42501'; end if;
 if p_units is null or p_units<=0 then raise exception 'red_invalid_units' using errcode='22023'; end if;
 insert into vvr.red_deposits(txid,units,recorded_by) values(p_txid,p_units,p_actor) on conflict do nothing;
 if not found then return '{"status":"duplicate"}'; end if;
 update vvr.red_controls set fund=fund+p_units where id;
 insert into vvr.finance_ledger(kind,amount,unit,ref,note) values('reserve',p_units/10000.0,'USDT',p_txid,'red fund deposit')
  on conflict do nothing;
 return jsonb_build_object('status','ok','fund',(select fund from vvr.red_controls where id)::text);
end;
$$;

/** Owner: set the daily budget (units). Fund changes only through deposits, awards and spends. */
create function public.vvr_red_budget(p_actor uuid,p_units bigint)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
 if vvr.require_admin(p_actor)<>'owner' then raise exception 'red_owner_required' using errcode='42501'; end if;
 update vvr.red_controls set daily_budget=p_units where id;
 return jsonb_build_object('status','ok','dailyBudget',p_units::text);
end;
$$;

/** Owner: fund, budget, liabilities, last days and the review queue in one read. */
create function public.vvr_red_admin(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare policy vvr.red_controls;
begin
 if vvr.require_admin(p_actor)<>'owner' then raise exception 'red_owner_required' using errcode='42501'; end if;
 select * into strict policy from vvr.red_controls where id;
 return jsonb_build_object('enabled',policy.enabled,'requestsOpen',policy.withdrawals_enabled,
  'rewardsOpen',(select enabled from vvr.network_features where name='red_rewards'),
  'fund',policy.fund::text,'dailyBudget',policy.daily_budget::text,'minimum',policy.minimum::text,
  'liabilities',(select coalesce(sum(available+held),0) from vvr.red_wallets)::text,
  'deposits',(select coalesce(sum(units),0) from vvr.red_deposits)::text,
  'paid',(select coalesce(sum(units),0) from vvr.red_withdrawals where status='paid')::text,
  'reportsToday',(select count(*) from vvr.red_reports where day=(clock_timestamp() at time zone 'UTC')::date),
  'days',coalesce((select jsonb_agg(to_jsonb(e) order by e.day desc) from (select day,factor,awarded::text,players,budget::text
    from vvr.red_epochs order by day desc limit 7) e),'[]'::jsonb),
  'queue',coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at) from (select id,units::text,status,created_at,reviewed_at,destination
    from vvr.red_withdrawals where status in ('requested','reviewed') order by created_at limit 50) q),'[]'::jsonb));
end;
$$;
revoke all on function public.vvr_red_admin(uuid) from public,anon,authenticated,service_role;
grant execute on function public.vvr_red_admin(uuid) to service_role;

revoke all on function public.vvr_red_report(uuid,jsonb),public.vvr_red_close_day(uuid,date),public.vvr_red_spend(uuid,uuid,text),
 public.vvr_red_payout_snapshot(uuid,uuid),public.vvr_red_settle(uuid,uuid,text,bigint,bigint),public.vvr_red_deposit(uuid,text,bigint),
 public.vvr_red_budget(uuid,bigint) from public,anon,authenticated,service_role;
grant execute on function public.vvr_red_report(uuid,jsonb),public.vvr_red_close_day(uuid,date),public.vvr_red_spend(uuid,uuid,text),
 public.vvr_red_payout_snapshot(uuid,uuid),public.vvr_red_settle(uuid,uuid,text,bigint,bigint),public.vvr_red_deposit(uuid,text,bigint),
 public.vvr_red_budget(uuid,bigint) to service_role;
notify pgrst,'reload schema';
