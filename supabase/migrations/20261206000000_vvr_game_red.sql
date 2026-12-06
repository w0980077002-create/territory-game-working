set local lock_timeout = '5s';

-- Game red diamonds (Shipyard, no withdrawal) move from the device save to W066.
-- They are a separate currency: their own account table and journal, never vvr.wallets,
-- gems, gold, Stars or the backed USDT ledger (vvr.red_wallets). Only the server computes
-- production from the stored fleet and the clock; the client never sends an amount.
-- Closed by the `shipyard_red` feature: while it is off only admins and marked test
-- accounts use the server account, everybody else keeps the previous local mode.
insert into vvr.network_features values ('shipyard_red',false) on conflict do nothing;

create table vvr.game_red_accounts (
 player_id uuid primary key references vvr.players(id),
 balance bigint not null default 0 check (balance between 0 and 1000000000),
 -- Levels of the red-producing drakkars (1–3 ships, level 1–5): 1 red per level-hour.
 levels smallint[] not null default '{1}' check (
  cardinality(levels) between 1 and 3 and 1<=all(levels) and 5>=all(levels)),
 stored numeric(14,6) not null default 0 check (stored>=0),
 last_at timestamptz not null default now(),
 imported_legacy bigint check (imported_legacy between 0 and 1000000000),
 revision integer not null default 0,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

-- Append-only journal: every change of a balance, one row per operation.
create table vvr.game_red_journal (
 id bigint generated always as identity primary key,
 player_id uuid not null references vvr.players(id),
 operation_id uuid not null,
 kind text not null check (kind in ('open','claim','seal','reset','restore')),
 delta bigint not null,
 balance_after bigint not null check (balance_after between 0 and 1000000000),
 detail jsonb not null default '{}',
 at timestamptz not null default now(),
 unique (player_id,operation_id)
);
create index game_red_journal_player on vvr.game_red_journal(player_id,id desc);

alter table vvr.game_red_accounts enable row level security;
alter table vvr.game_red_journal enable row level security;
revoke all on vvr.game_red_accounts,vvr.game_red_journal from public,anon,authenticated,service_role;

create function vvr.game_red_rules()
returns jsonb language sql immutable set search_path=pg_catalog
as $$ select '{"perLevelHour":1,"maxStoredHours":12,"sealPrice":20,"maxSeals":50,"maxShips":3,"maxLevel":5}'::jsonb $$;

create function vvr.game_red_allowed(p_player uuid)
returns boolean language sql stable set search_path=pg_catalog
as $$
 select vvr.network_allowed(p_player,'shipyard_red')
  or exists(select from vvr.test_players where player_id=p_player)
  or exists(select from vvr.admin_access where player_id=p_player)
$$;

-- Production since last_at, capped at 12 hours of the current fleet.
create function vvr.game_red_preview(a vvr.game_red_accounts,p_now timestamptz)
returns numeric language sql stable set search_path=pg_catalog
as $$
 select least(rate*12, a.stored+rate*greatest(0,extract(epoch from (p_now-a.last_at)))/3600)
 from (select (select coalesce(sum(l),0) from unnest(a.levels) l)::numeric rate) r
$$;

-- Local resets the client must mirror (reversible: the device keeps a backup per run).
create table vvr.red_reset_runs (
 id uuid primary key default gen_random_uuid(),
 status text not null default 'preview' check (status in ('preview','applied','restored','cancelled')),
 note text not null check (length(note) between 3 and 280),
 preview jsonb not null,
 summary jsonb,
 created_at timestamptz not null default now(),
 applied_at timestamptz,
 restored_at timestamptz
);
create unique index red_reset_one_open on vvr.red_reset_runs((true)) where status in ('preview','applied');
create table vvr.red_reset_backup (
 run_id uuid not null references vvr.red_reset_runs(id),
 player_id uuid not null references vvr.players(id),
 game_balance bigint not null,
 game_stored numeric(14,6) not null,
 backed_available bigint not null,
 primary key (run_id,player_id)
);
alter table vvr.red_reset_runs enable row level security;
alter table vvr.red_reset_backup enable row level security;
revoke all on vvr.red_reset_runs,vvr.red_reset_backup from public,anon,authenticated,service_role;

create function vvr.game_red_reset_info()
returns jsonb language sql stable set search_path=pg_catalog
as $$
 select jsonb_build_object(
  'applied',coalesce((select jsonb_agg(id order by applied_at) from vvr.red_reset_runs where status in ('applied','restored')),'[]'),
  'restored',coalesce((select jsonb_agg(id order by restored_at) from vvr.red_reset_runs where status='restored'),'[]'))
$$;

create function vvr.game_red_reply(a vvr.game_red_accounts,p_extra jsonb default '{}')
returns jsonb language sql stable set search_path=pg_catalog
as $$
 select jsonb_build_object('status','ok','balance',a.balance,'levels',to_jsonb(a.levels),
  'stored',round(vvr.game_red_preview(a,statement_timestamp()),6),
  'rate',(select coalesce(sum(l),0) from unnest(a.levels) l),
  'serverNow',statement_timestamp(),'rules',vvr.game_red_rules(),'reset',vvr.game_red_reset_info())||p_extra
$$;

/**
 * p_action:
 *  state — read (opens the account on first use with the starter drakkar, level 1). The device may
 *          report its old drakkar levels and local balance once: both are kept only as evidence in
 *          the journal and never change the fleet or the balance (a forged save gains nothing);
 *  claim — move the whole produced reds to the balance (fraction stays on the ships);
 *  seal  — trade 20 reds per summon seal, p_body.count 1–50, the device applies the seals once
 *          per operation id.
 * Writes need an operation id. A repeated id returns the first result without a second change.
 */
create function public.vvr_game_red(p_player uuid,p_action text,p_operation uuid default null,p_body jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare
 a vvr.game_red_accounts;
 j vvr.game_red_journal;
 produced numeric;
 whole bigint;
 seals integer;
 cost bigint;
 legacy smallint[];
 reported bigint;
begin
 if p_action not in ('state','claim','seal') then raise exception 'invalid_action' using errcode='22023'; end if;
 perform 1 from vvr.players where id=p_player for no key update;
 if not found then raise exception 'verified_player_required' using errcode='42501'; end if;
 if not vvr.game_red_allowed(p_player) then
  return jsonb_build_object('status','disabled','reset',vvr.game_red_reset_info());
 end if;
 if p_action<>'state' and p_operation is null then raise exception 'operation_required' using errcode='22023'; end if;
 if p_body is null or jsonb_typeof(p_body)<>'object' then raise exception 'invalid_body' using errcode='22023'; end if;

 select * into a from vvr.game_red_accounts where player_id=p_player for update;
 if not found then
  -- Old drakkar levels reported by the device: evidence for the owner only (at most three, 1–5).
  begin
   select array_agg(v::smallint order by o) into legacy
   from jsonb_array_elements_text(coalesce(p_body->'legacyLevels','[]')) with ordinality e(v,o)
   where o<=3;
  exception when others then legacy:=null;
  end;
  if legacy is not null and (cardinality(legacy)=0 or not (1<=all(legacy) and 5>=all(legacy))) then legacy:=null; end if;
  reported:=case when jsonb_typeof(p_body->'legacyBalance')='number'
   then least(greatest((p_body->>'legacyBalance')::numeric,0),1000000000)::bigint end;
  insert into vvr.game_red_accounts(player_id,imported_legacy) values(p_player,reported) returning * into a;
  insert into vvr.game_red_journal(player_id,operation_id,kind,delta,balance_after,detail)
   values(p_player,gen_random_uuid(),'open',0,0,jsonb_build_object('levels',to_jsonb(a.levels),
    'legacyLevelsReported',to_jsonb(legacy),'legacyBalanceReported',reported));
 end if;
 if p_action='state' then return vvr.game_red_reply(a); end if;

 select * into j from vvr.game_red_journal where player_id=p_player and operation_id=p_operation;
 if found then
  if j.kind<>p_action then raise exception 'operation_conflict' using errcode='23505'; end if;
  return vvr.game_red_reply(a,jsonb_build_object('operation',jsonb_build_object(
   'id',j.operation_id,'kind',j.kind,'delta',j.delta,'detail',j.detail,'repeated',true)));
 end if;

 if p_action='claim' then
  produced:=vvr.game_red_preview(a,statement_timestamp());
  whole:=floor(produced+0.000000001);
  if whole<=0 then return vvr.game_red_reply(a,'{"result":"nothing"}'); end if;
  if a.balance+whole>1000000000 then return vvr.game_red_reply(a,'{"result":"limit"}'); end if;
  update vvr.game_red_accounts set balance=balance+whole,stored=greatest(0,produced-whole),
   last_at=statement_timestamp(),revision=revision+1,updated_at=statement_timestamp()
   where player_id=p_player returning * into a;
  insert into vvr.game_red_journal(player_id,operation_id,kind,delta,balance_after,detail)
   values(p_player,p_operation,'claim',whole,a.balance,jsonb_build_object('produced',round(produced,6)))
   returning * into j;
 else
  if jsonb_typeof(p_body->'count')<>'number' then raise exception 'invalid_count' using errcode='22023'; end if;
  seals:=(p_body->>'count')::numeric;
  if seals<>(p_body->>'count')::numeric or seals<1 or seals>50 then raise exception 'invalid_count' using errcode='22023'; end if;
  cost:=seals*20;
  update vvr.game_red_accounts set balance=balance-cost,revision=revision+1,updated_at=statement_timestamp()
   where player_id=p_player and balance>=cost returning * into a;
  if not found then
   select * into a from vvr.game_red_accounts where player_id=p_player;
   return vvr.game_red_reply(a,'{"result":"insufficient"}');
  end if;
  insert into vvr.game_red_journal(player_id,operation_id,kind,delta,balance_after,detail)
   values(p_player,p_operation,'seal',-cost,a.balance,jsonb_build_object('seals',seals))
   returning * into j;
 end if;
 return vvr.game_red_reply(a,jsonb_build_object('result','ok','operation',jsonb_build_object(
  'id',j.operation_id,'kind',j.kind,'delta',j.delta,'detail',j.detail,'repeated',false)));
end;
$$;

-- ───────────── Full red reset: preview → apply → (optional) restore ─────────────
-- Run only from the SQL editor by the owner (no Edge Function route). Touches game red accounts
-- and backed red available balances only; gold, gems, Stars, purchases, items and saves are untouched.
create function vvr.red_reset_preview(p_note text)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare run vvr.red_reset_runs; summary jsonb;
begin
 select jsonb_build_object(
  'gameAccounts',(select count(*) from vvr.game_red_accounts),
  'gameWithBalance',(select count(*) from vvr.game_red_accounts where balance>0 or stored>0),
  'gameBalance',(select coalesce(sum(balance),0) from vvr.game_red_accounts),
  'gameStored',(select coalesce(round(sum(stored),6),0) from vvr.game_red_accounts),
  'backedWallets',(select count(*) from vvr.red_wallets where available>0 or held>0),
  'backedAvailable',(select coalesce(sum(available),0) from vvr.red_wallets),
  'backedHeld',(select coalesce(sum(held),0) from vvr.red_wallets),
  'byOrigin',(select coalesce(jsonb_object_agg(origin,jsonb_build_object('players',n,'balance',b)),'{}') from (
    select case when exists(select from vvr.test_players t where t.player_id=g.player_id) then 'test'
     when exists(select from vvr.admin_access x where x.player_id=g.player_id) then 'admin' else 'player' end origin,
     count(*) n,sum(balance) b from vvr.game_red_accounts g group by 1) o),
  'players',(select coalesce(jsonb_agg(jsonb_build_object('player',g.player_id,'balance',g.balance,
     'stored',round(g.stored,6),'levels',to_jsonb(g.levels),'importedLegacy',g.imported_legacy) order by g.balance desc),'[]')
    from vvr.game_red_accounts g where g.balance>0 or g.stored>0)
 ) into summary;
 insert into vvr.red_reset_runs(note,preview) values(p_note,summary) returning * into run;
 return jsonb_build_object('run',run.id,'confirm','RESET '||run.id,'preview',summary);
end;
$$;

create function vvr.red_reset_apply(p_run uuid,p_confirm text)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare run vvr.red_reset_runs; held bigint; n integer; totals jsonb;
begin
 select * into run from vvr.red_reset_runs where id=p_run for update;
 if not found or run.status<>'preview' then raise exception 'reset_run_not_in_preview' using errcode='22023'; end if;
 if p_confirm is distinct from 'RESET '||p_run then raise exception 'reset_confirmation_required' using errcode='22023'; end if;
 select coalesce(sum(w.held),0) into held from vvr.red_wallets w;
 if held>0 then raise exception 'backed_red_held_resolve_withdrawals_first' using errcode='22023'; end if;
 lock table vvr.game_red_accounts,vvr.red_wallets in share row exclusive mode;
 insert into vvr.red_reset_backup(run_id,player_id,game_balance,game_stored,backed_available)
 select p_run,p.id,coalesce(g.balance,0),coalesce(g.stored,0),coalesce(w.available,0)
 from vvr.players p left join vvr.game_red_accounts g on g.player_id=p.id left join vvr.red_wallets w on w.player_id=p.id
 where coalesce(g.balance,0)>0 or coalesce(g.stored,0)>0 or coalesce(w.available,0)>0;
 get diagnostics n=row_count;
 insert into vvr.game_red_journal(player_id,operation_id,kind,delta,balance_after,detail)
 select g.player_id,p_run,'reset',-g.balance,0,jsonb_build_object('stored',round(g.stored,6))
 from vvr.game_red_accounts g where g.balance>0 or g.stored>0;
 update vvr.game_red_accounts set balance=0,stored=0,last_at=statement_timestamp(),revision=revision+1,updated_at=statement_timestamp()
  where balance>0 or stored>0;
 update vvr.red_wallets set available=0 where available>0;
 select jsonb_build_object('players',n,
  'gameBalance',(select coalesce(sum(game_balance),0) from vvr.red_reset_backup where run_id=p_run),
  'gameStored',(select coalesce(round(sum(game_stored),6),0) from vvr.red_reset_backup where run_id=p_run),
  'backedAvailable',(select coalesce(sum(backed_available),0) from vvr.red_reset_backup where run_id=p_run)) into totals;
 update vvr.red_reset_runs set status='applied',applied_at=statement_timestamp(),summary=totals where id=p_run;
 return jsonb_build_object('status','applied','run',p_run,'summary',totals);
end;
$$;

-- Restore adds the backed-up amounts to what players hold now (reds earned after the reset stay).
create function vvr.red_reset_restore(p_run uuid,p_confirm text)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare run vvr.red_reset_runs; n integer;
begin
 select * into run from vvr.red_reset_runs where id=p_run for update;
 if not found or run.status<>'applied' then raise exception 'reset_run_not_applied' using errcode='22023'; end if;
 if p_confirm is distinct from 'RESTORE '||p_run then raise exception 'restore_confirmation_required' using errcode='22023'; end if;
 lock table vvr.game_red_accounts,vvr.red_wallets in share row exclusive mode;
 update vvr.game_red_accounts g set balance=least(1000000000,g.balance+b.game_balance),
  stored=g.stored+b.game_stored,revision=revision+1,updated_at=statement_timestamp()
  from vvr.red_reset_backup b where b.run_id=p_run and b.player_id=g.player_id and (b.game_balance>0 or b.game_stored>0);
 get diagnostics n=row_count;
 insert into vvr.game_red_journal(player_id,operation_id,kind,delta,balance_after,detail)
 select b.player_id,md5('restore:'||p_run)::uuid,'restore',b.game_balance,g.balance,jsonb_build_object('stored',b.game_stored)
 from vvr.red_reset_backup b join vvr.game_red_accounts g on g.player_id=b.player_id
 where b.run_id=p_run and (b.game_balance>0 or b.game_stored>0);
 update vvr.red_wallets w set available=w.available+b.backed_available
  from vvr.red_reset_backup b where b.run_id=p_run and b.player_id=w.player_id and b.backed_available>0;
 update vvr.red_reset_runs set status='restored',restored_at=statement_timestamp() where id=p_run;
 return jsonb_build_object('status','restored','run',p_run,'gameAccounts',n);
end;
$$;

create function vvr.red_reset_cancel(p_run uuid)
returns jsonb language sql security definer set search_path=pg_catalog
as $$
 update vvr.red_reset_runs set status='cancelled' where id=p_run and status='preview'
 returning jsonb_build_object('status','cancelled','run',id)
$$;

revoke all on function vvr.game_red_rules(),vvr.game_red_allowed(uuid),vvr.game_red_preview(vvr.game_red_accounts,timestamptz),
 vvr.game_red_reset_info(),vvr.game_red_reply(vvr.game_red_accounts,jsonb),public.vvr_game_red(uuid,text,uuid,jsonb),
 vvr.red_reset_preview(text),vvr.red_reset_apply(uuid,text),vvr.red_reset_restore(uuid,text),vvr.red_reset_cancel(uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.vvr_game_red(uuid,text,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
