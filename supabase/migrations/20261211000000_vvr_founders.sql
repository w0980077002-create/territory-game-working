-- S$s FOUNDERS: red diamonds that record confirmed voluntary financial support of the studio. 1 red = 1 USDT equivalent.
-- An accounting of support, not a shop item: nothing here sells, invoices or takes payments, and nothing touches the
-- Stars shop, the Shipyard (vvr.game_red_*), the frozen payout ledger (vvr.red_*), gems or any game wallet.
-- Red diamonds are credited only by the owner, by hand, for support already confirmed. Not tradable, not exchangeable,
-- never paid out. Everything starts closed: the global switch and every personal switch are off. The switches govern
-- new support only; a balance once credited is always shown to its owner.

create table vvr.founders_controls (
 id boolean primary key default true check(id),
 enabled boolean not null default false,
 updated_at timestamptz not null default clock_timestamp()
);
insert into vvr.founders_controls(id) values(true);

-- Personal switch: with the global switch on too, new support is open to this player. It never hides red diamonds
-- already credited.
create table vvr.founders_access (
 player_id uuid primary key references vvr.players(id),
 enabled boolean not null default false,
 changed_at timestamptz not null default clock_timestamp(),
 changed_by uuid references vvr.players(id)
);

create table vvr.founders_wallets (
 player_id uuid primary key references vvr.players(id),
 red_cents bigint not null default 0 check(red_cents>=0),
 support_usdt numeric(14,2) not null default 0,
 updated_at timestamptz not null default clock_timestamp()
);

-- Permanent journal: every change of a red balance is one row; rows are never updated or deleted.
-- manual: confirmed support (currency, amount, USDT equivalent, payment id); reversal: cancels one manual row;
-- correction: signed adjustment of red diamonds only.
create table vvr.founders_ledger (
 id bigint generated always as identity primary key,
 player_id uuid not null references vvr.players(id),
 kind text not null check(kind in ('manual','reversal','correction')),
 red_cents bigint not null check(red_cents<>0),
 usdt numeric(14,2) not null default 0,
 currency text check(currency in ('USDT','TON','XTR')),
 amount numeric(24,9) check(amount>0),
 payment_ref text check(char_length(payment_ref) between 1 and 200),
 reverses bigint references vvr.founders_ledger(id),
 reason text not null check(char_length(reason) between 3 and 280),
 actor uuid not null references vvr.players(id),
 operation uuid not null unique,
 balance_after bigint not null check(balance_after>=0),
 created_at timestamptz not null default clock_timestamp(),
 check(kind<>'manual' or (red_cents>0 and usdt>0 and currency is not null and amount is not null and payment_ref is not null and reverses is null)),
 check(kind<>'reversal' or (red_cents<0 and usdt<0 and reverses is not null)),
 check(kind<>'correction' or (usdt=0 and currency is null and reverses is null))
);
-- One payment is counted once.
create unique index founders_payment_once on vvr.founders_ledger(currency,payment_ref) where kind='manual';
create unique index founders_reversed_once on vvr.founders_ledger(reverses) where reverses is not null;
create index founders_ledger_player on vvr.founders_ledger(player_id,id desc);

create function vvr.founders_append_only() returns trigger language plpgsql set search_path=pg_catalog as $$
begin raise exception 'founders_ledger_is_append_only' using errcode='42501'; end;
$$;
create trigger founders_ledger_append_only before update or delete on vvr.founders_ledger
 for each row execute function vvr.founders_append_only();

alter table vvr.founders_controls enable row level security;
alter table vvr.founders_access enable row level security;
alter table vvr.founders_wallets enable row level security;
alter table vvr.founders_ledger enable row level security;
revoke all on vvr.founders_controls,vvr.founders_access,vvr.founders_wallets,vvr.founders_ledger
 from public,anon,authenticated,service_role;

/** The only writer of balances: one journal row and the wallet in the same transaction. */
create function vvr.founders_post(p_player uuid,p_kind text,p_red bigint,p_usdt numeric,p_currency text,p_amount numeric,
 p_ref text,p_reverses bigint,p_reason text,p_actor uuid,p_operation uuid)
returns vvr.founders_ledger language plpgsql set search_path=pg_catalog as $$
declare w vvr.founders_wallets; v_row vvr.founders_ledger;
begin
 insert into vvr.founders_wallets(player_id) values(p_player) on conflict do nothing;
 select * into strict w from vvr.founders_wallets where player_id=p_player for update;
 if w.red_cents+p_red<0 then raise exception 'founders_insufficient' using errcode='23514'; end if;
 update vvr.founders_wallets set red_cents=red_cents+p_red,support_usdt=support_usdt+p_usdt,updated_at=clock_timestamp()
  where player_id=p_player;
 insert into vvr.founders_ledger(player_id,kind,red_cents,usdt,currency,amount,payment_ref,reverses,reason,actor,operation,balance_after)
  values(p_player,p_kind,p_red,p_usdt,p_currency,p_amount,p_ref,p_reverses,p_reason,p_actor,p_operation,w.red_cents+p_red)
  returning * into v_row;
 return v_row;
end;
$$;

create function vvr.founders_red_text(p_cents bigint) returns text language sql immutable set search_path=pg_catalog as $$
 select trim(trailing '.' from trim(trailing '0' from to_char(coalesce(p_cents,0)/100.0,'FM9999999999990.00')))
$$;

/** Player view. A player with red diamonds always sees the balance and the status, whatever the switches say.
 * The switches only open new support: with both on, `open` is true (and the section shows even with no balance yet).
 * Everyone else gets nothing. Sent with the login reply, so it costs the game no extra request. */
create function public.vvr_founders_state(p_player uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare v_cents bigint:=coalesce((select red_cents from vvr.founders_wallets where player_id=p_player),0);
 v_open boolean:=coalesce((select enabled from vvr.founders_controls where id),false)
  and coalesce((select enabled from vvr.founders_access where player_id=p_player),false);
begin
 if v_cents=0 and not v_open then return '{"visible":false}'; end if;
 return jsonb_build_object('visible',true,'red',vvr.founders_red_text(v_cents),'founder',v_cents>0,'open',v_open);
end;
$$;

/** S$s FOUNDERS section of the admin panel. Owner only (role owner, unlocked by password). */
create function public.vvr_founders_admin(p_actor uuid,p_command jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare v_role text:=vvr.require_admin(p_actor); v_action text:=p_command->>'kind'; c vvr.founders_controls;
 v_target uuid; v_op uuid; v_reason text; v_usdt numeric; v_red bigint; v_currency text; v_amount numeric; v_ref text;
 v_row vvr.founders_ledger; v_old vvr.founders_ledger; v_q text; v_flag boolean;
begin
 if v_role<>'owner' then raise exception 'founders_owner_required' using errcode='42501'; end if;
 if v_action is null or v_action not in ('state','find','global','access','credit','reverse','correct') then
  raise exception 'founders_invalid_action' using errcode='22023';
 end if;
 select * into strict c from vvr.founders_controls where id for update;

 if v_action='global' then
  v_flag:=(p_command->>'enabled')::boolean;
  if v_flag is null then raise exception 'founders_invalid_switch' using errcode='22023'; end if;
  update vvr.founders_controls set enabled=v_flag,updated_at=clock_timestamp() where id;
  insert into vvr.admin_actions(actor_telegram,actor_role,kind,reason,args,result)
   select telegram_id,v_role,'founders_global','owner_switch',jsonb_build_object('enabled',v_flag),'{"status":"ok"}' from vvr.players where id=p_actor;
 elsif v_action='access' then
  v_target:=(p_command->>'player')::uuid; v_flag:=(p_command->>'enabled')::boolean;
  if v_flag is null or not exists(select from vvr.players where id=v_target) then raise exception 'founders_invalid_player' using errcode='22023'; end if;
  insert into vvr.founders_access(player_id,enabled,changed_by) values(v_target,v_flag,p_actor)
   on conflict (player_id) do update set enabled=excluded.enabled,changed_at=clock_timestamp(),changed_by=p_actor;
  insert into vvr.admin_actions(actor_telegram,actor_role,kind,reason,args,result)
   select telegram_id,v_role,'founders_access','owner_switch',jsonb_build_object('player',v_target,'enabled',v_flag),'{"status":"ok"}' from vvr.players where id=p_actor;
 elsif v_action in ('credit','reverse','correct') then
  v_op:=(p_command->>'operation')::uuid; v_reason:=btrim(p_command->>'reason');
  if v_op is null or v_reason is null or char_length(v_reason) not between 3 and 280 then
   raise exception 'founders_invalid_command' using errcode='22023';
  end if;
  select * into v_old from vvr.founders_ledger where operation=v_op;
  if found then return jsonb_build_object('status','repeated','entry',v_old.id); end if;
  if v_action='credit' then
   v_target:=(p_command->>'player')::uuid; v_currency:=p_command->>'currency'; v_ref:=btrim(p_command->>'paymentRef');
   v_amount:=(p_command->>'amount')::numeric; v_usdt:=round((p_command->>'usdt')::numeric,2);
   if not exists(select from vvr.players where id=v_target) or v_currency is null or v_currency not in ('USDT','TON','XTR')
     or v_amount is null or v_amount<=0 or v_amount>1e12 or v_usdt is null or v_usdt<0.01 or v_usdt>1000000
     or v_ref is null or char_length(v_ref) not between 1 and 200 then
    raise exception 'founders_invalid_credit' using errcode='22023';
   end if;
   if exists(select from vvr.founders_ledger l where l.currency=v_currency and l.payment_ref=v_ref and l.kind='manual') then
    return '{"status":"duplicate_payment"}';
   end if;
   v_row:=vvr.founders_post(v_target,'manual',(v_usdt*100)::bigint,v_usdt,v_currency,v_amount,v_ref,null,v_reason,p_actor,v_op);
  elsif v_action='reverse' then
   select * into v_old from vvr.founders_ledger where id=(p_command->>'entry')::bigint;
   if not found or v_old.kind<>'manual' then return '{"status":"unknown_entry"}'; end if;
   if exists(select from vvr.founders_ledger l where l.reverses=v_old.id) then return '{"status":"already_reversed"}'; end if;
   select w.red_cents into v_red from vvr.founders_wallets w where w.player_id=v_old.player_id for update;
   if v_red<v_old.red_cents then return jsonb_build_object('status','insufficient','red',vvr.founders_red_text(v_red)); end if;
   v_row:=vvr.founders_post(v_old.player_id,'reversal',-v_old.red_cents,-v_old.usdt,null,null,null,v_old.id,v_reason,p_actor,v_op);
  else
   v_target:=(p_command->>'player')::uuid; v_red:=round((p_command->>'red')::numeric*100);
   if not exists(select from vvr.players where id=v_target) or v_red is null or v_red=0 or abs(v_red)>100000000 then
    raise exception 'founders_invalid_correction' using errcode='22023';
   end if;
   if v_red<0 and coalesce((select w.red_cents from vvr.founders_wallets w where w.player_id=v_target),0)+v_red<0 then
    return '{"status":"insufficient"}';
   end if;
   v_row:=vvr.founders_post(v_target,'correction',v_red,0,null,null,null,null,v_reason,p_actor,v_op);
  end if;
  return jsonb_build_object('status','ok','entry',v_row.id,'red',vvr.founders_red_text(v_row.balance_after));
 elsif v_action='find' then
  v_q:=btrim(coalesce(p_command->>'query',''));
  if char_length(v_q) not between 1 and 64 then raise exception 'founders_invalid_query' using errcode='22023'; end if;
  return jsonb_build_object('status','ok','players',coalesce((select jsonb_agg(to_jsonb(r)) from (
   select p.id player,p.display_name name,p.telegram_id telegram,vvr.founders_red_text(w.red_cents) red,coalesce(a.enabled,false) access
   from vvr.players p left join vvr.founders_wallets w on w.player_id=p.id left join vvr.founders_access a on a.player_id=p.id
   where p.telegram_id=v_q or p.display_name ilike '%'||replace(replace(replace(v_q,'\','\\'),'%','\%'),'_','\_')||'%'
   order by (p.telegram_id=v_q) desc,p.display_name limit 20) r),'[]'::jsonb));
 end if;

 select * into strict c from vvr.founders_controls where id;
 return jsonb_build_object('status','ok','enabled',c.enabled,
  'totalRed',vvr.founders_red_text((select coalesce(sum(red_cents),0) from vvr.founders_wallets)::bigint),
  'totalUsdt',(select coalesce(sum(support_usdt),0) from vvr.founders_wallets)::text,
  'founders',(select count(*) from vvr.founders_wallets where red_cents>0),
  'players',coalesce((select jsonb_agg(to_jsonb(r) order by r.access desc,r.cents desc) from (
   select p.id player,p.display_name name,p.telegram_id telegram,vvr.founders_red_text(w.red_cents) red,coalesce(w.red_cents,0) cents,
    coalesce(w.support_usdt,0)::text usdt,coalesce(a.enabled,false) access
   from vvr.players p left join vvr.founders_wallets w on w.player_id=p.id left join vvr.founders_access a on a.player_id=p.id
   where w.player_id is not null or a.enabled limit 200) r),'[]'::jsonb),
  'journal',coalesce((select jsonb_agg(to_jsonb(j) order by j.id desc) from (
   select l.id,l.kind,vvr.founders_red_text(abs(l.red_cents)) red,l.red_cents<0 debit,l.usdt::text usdt,l.currency,l.amount::text amount,
    l.payment_ref ref,l.reverses,l.reason,l.created_at at,p.display_name name,p.telegram_id telegram,
    exists(select from vvr.founders_ledger x where x.reverses=l.id) reversed
   from vvr.founders_ledger l join vvr.players p on p.id=l.player_id order by l.id desc limit 100) j),'[]'::jsonb));
end;
$$;

revoke all on function vvr.founders_post(uuid,text,bigint,numeric,text,numeric,text,bigint,text,uuid,uuid),
 vvr.founders_red_text(bigint),vvr.founders_append_only() from public,anon,authenticated,service_role;
revoke all on function public.vvr_founders_state(uuid),public.vvr_founders_admin(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.vvr_founders_state(uuid),public.vvr_founders_admin(uuid,jsonb) to service_role;
notify pgrst,'reload schema';
