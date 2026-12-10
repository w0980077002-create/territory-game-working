-- S$s FOUNDERS: red diamonds that record confirmed financial support of the studio. 1 red = 1 USDT of support.
-- A separate ledger: no link to Shipyard rubies (vvr.game_red_*), the frozen backed-red payout ledger (vvr.red_*),
-- gems or any game wallet. Red diamonds are only credited by the server: by a paid Telegram Stars order or by the
-- owner for support received earlier (TON, USDT, Stars). Not tradable, not exchangeable, never paid out.
-- Everything starts closed: the global switch and every personal switch are off.

create table vvr.founders_controls (
 id boolean primary key default true check(id),
 enabled boolean not null default false,
 -- Stars that bring the studio about 1 USDT (Telegram pays developers ~0.013 USD per Star).
 stars_per_usdt integer not null default 77 check(stars_per_usdt between 10 and 1000),
 tiers integer[] not null default '{5,10,25,50,100}' check(cardinality(tiers) between 1 and 8 and 0<all(tiers) and 10000>=all(tiers)),
 updated_at timestamptz not null default clock_timestamp()
);
insert into vvr.founders_controls(id) values(true);

-- Personal permission to see the support offer. Switched off automatically after a successful payment.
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
create table vvr.founders_ledger (
 id bigint generated always as identity primary key,
 player_id uuid not null references vvr.players(id),
 kind text not null check(kind in ('stars','manual','refund','correction')),
 red_cents bigint not null check(red_cents<>0),
 usdt numeric(14,2) not null default 0,
 currency text check(currency in ('USDT','TON','XTR')),
 amount numeric(24,9) check(amount>0),
 payment_ref text check(char_length(payment_ref) between 1 and 200),
 reverses bigint references vvr.founders_ledger(id),
 order_id uuid references vvr.stars_orders(id),
 reason text not null check(char_length(reason) between 3 and 280),
 actor uuid references vvr.players(id),
 operation uuid unique,
 balance_after bigint not null check(balance_after>=0),
 created_at timestamptz not null default clock_timestamp(),
 check(kind not in ('stars','manual') or (red_cents>0 and usdt>0 and currency is not null and amount is not null and payment_ref is not null)),
 check(kind<>'refund' or (red_cents<0 and reverses is not null)),
 check(kind<>'correction' or (usdt=0 and currency is null and reverses is null))
);
-- One payment credits once, whichever path (Stars webhook or the owner) reports it.
create unique index founders_payment_once on vvr.founders_ledger(currency,payment_ref) where kind in ('stars','manual');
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
 p_ref text,p_reverses bigint,p_order uuid,p_reason text,p_actor uuid,p_operation uuid)
returns vvr.founders_ledger language plpgsql set search_path=pg_catalog as $$
declare w vvr.founders_wallets; v_row vvr.founders_ledger;
begin
 insert into vvr.founders_wallets(player_id) values(p_player) on conflict do nothing;
 select * into strict w from vvr.founders_wallets where player_id=p_player for update;
 if w.red_cents+p_red<0 then raise exception 'founders_insufficient' using errcode='23514'; end if;
 update vvr.founders_wallets set red_cents=red_cents+p_red,support_usdt=support_usdt+p_usdt,updated_at=clock_timestamp()
  where player_id=p_player;
 insert into vvr.founders_ledger(player_id,kind,red_cents,usdt,currency,amount,payment_ref,reverses,order_id,reason,actor,operation,balance_after)
  values(p_player,p_kind,p_red,p_usdt,p_currency,p_amount,p_ref,p_reverses,p_order,p_reason,p_actor,p_operation,w.red_cents+p_red)
  returning * into v_row;
 return v_row;
end;
$$;

create function vvr.founders_red_text(p_cents bigint) returns text language sql immutable set search_path=pg_catalog as $$
 select trim(trailing '.' from trim(trailing '0' from to_char(coalesce(p_cents,0)/100.0,'FM9999999999990.00')))
$$;

create function vvr.founders_offer_open(p_player uuid) returns boolean language sql stable set search_path=pg_catalog as $$
 select (select enabled from vvr.founders_controls where id)
  and coalesce((select enabled from vvr.founders_access where player_id=p_player),false)
$$;

-- Stars offers for the support tiers. Inactive, so the general shop never lists or sells them; orders come only
-- from vvr_founders_order. The 'support-' prefix keeps them apart from the first-purchase gift.
insert into vvr.stars_offers(sku,kind,title,stars,gems,first_bonus,sort,active) values
 ('support-founders-5','support','S$s FOUNDERS · 5 USDT',385,0,false,90,false),
 ('support-founders-10','support','S$s FOUNDERS · 10 USDT',770,0,false,91,false),
 ('support-founders-25','support','S$s FOUNDERS · 25 USDT',1925,0,false,92,false),
 ('support-founders-50','support','S$s FOUNDERS · 50 USDT',3850,0,false,93,false),
 ('support-founders-100','support','S$s FOUNDERS · 100 USDT',7700,0,false,94,false)
on conflict (sku) do nothing;

/** Player view: own red diamonds and status (always, even when the system is off) and the offer if permitted. */
create function public.vvr_founders_state(p_player uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare w vvr.founders_wallets; c vvr.founders_controls; v_open boolean:=vvr.founders_offer_open(p_player);
begin
 select * into w from vvr.founders_wallets where player_id=p_player;
 select * into strict c from vvr.founders_controls where id;
 return jsonb_build_object('red',vvr.founders_red_text(w.red_cents),'founder',coalesce(w.red_cents,0)>0,'offer',v_open,
  'tiers',case when v_open then (select jsonb_agg(jsonb_build_object('usdt',t,'stars',t*c.stars_per_usdt) order by t)
   from unnest(c.tiers) t) else '[]'::jsonb end);
end;
$$;

/** A pending Stars order for one support tier; the Edge function turns it into an invoice (payload = order id). */
create function public.vvr_founders_order(p_player uuid,p_usdt integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare c vvr.founders_controls; v_sku text:='support-founders-'||p_usdt; v_order uuid; v_stars integer;
begin
 select * into strict c from vvr.founders_controls where id;
 if p_usdt is null or not p_usdt=any(c.tiers) or not exists(select from vvr.stars_offers o where o.sku=v_sku) then
  return '{"status":"unknown_offer"}';
 end if;
 if not vvr.founders_offer_open(p_player) then return '{"status":"unavailable"}'; end if;
 perform 1 from vvr.players where id=p_player for no key update;
 if (select count(*) from vvr.stars_orders where player_id=p_player and status='pending'
   and created_at>clock_timestamp()-interval '1 hour')>=20 then return '{"status":"too_many_orders"}'; end if;
 v_stars:=p_usdt*c.stars_per_usdt;
 insert into vvr.stars_orders(player_id,sku,stars,gems) values(p_player,v_sku,v_stars,0) returning id into v_order;
 return jsonb_build_object('status','ok','order',v_order,'title','S$s FOUNDERS · '||p_usdt||' USDT','stars',v_stars,
  'gems',0,'kind','founders','usdt',p_usdt);
end;
$$;

/** pre_checkout for a founders order: fresh, unpaid, and the player is still permitted (global and personal). */
create function vvr.founders_precheck(p_order vvr.stars_orders) returns boolean language sql stable set search_path=pg_catalog as $$
 select p_order.status='pending' and p_order.created_at>clock_timestamp()-interval '15 minutes'
  and vvr.founders_offer_open(p_order.player_id)
  and p_order.stars=(substring(p_order.sku from '^support-founders-([0-9]+)$'))::integer*(select stars_per_usdt from vvr.founders_controls where id)
$$;

-- Same function as in 20261128145359_vvr_shipyard_stars.sql with one branch for founders orders.
create or replace function public.vvr_shipyard_precheck(p_order uuid,p_telegram text,p_stars integer,p_query text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare order_row vvr.stars_orders;
begin
 select o.* into order_row from vvr.stars_orders o join vvr.players p on p.id=o.player_id
  where o.id=p_order and o.status='pending' and p.telegram_id=p_telegram and o.stars=p_stars for update of o;
 if not found then return false; end if;
 if order_row.sku like 'support-founders-%' then return vvr.founders_precheck(order_row); end if;
 if order_row.sku not like 'ship-%' then return public.vvr_stars_precheck(p_order,p_telegram,p_stars); end if;
 if p_stars<>250 or p_query is null or char_length(p_query) not between 1 and 128 then return false; end if;
 if exists(select from vvr.paid_hulls where order_id=p_order and state='pending' and checkout_id=p_query) then return true; end if;
 if not vvr.shipyard_sales_open(order_row.player_id) then return false; end if;
 update vvr.paid_hulls set checkout_at=clock_timestamp(),checkout_id=p_query where order_id=p_order and state='pending'
   and checkout_at is null and order_row.created_at>clock_timestamp()-interval '15 minutes';
 return found;
end;
$$;

-- The signed Telegram payment (vvr_stars_paid) and refunds move the order; this trigger moves the red diamonds in the
-- same transaction. Paid: credit at the order's USDT tier and close the personal permission. Refunded: reverse it.
create function vvr.founders_order_transition() returns trigger language plpgsql set search_path=pg_catalog as $$
declare v_usdt integer:=(substring(new.sku from '^support-founders-([0-9]+)$'))::integer; credit vvr.founders_ledger;
 bal bigint;
begin
 if v_usdt is null or new.status=old.status then return new; end if;
 if old.status='pending' and new.status='paid' and new.charge_id is not null then
  if not exists(select from vvr.founders_ledger where currency='XTR' and payment_ref=new.charge_id and kind in ('stars','manual')) then
   perform vvr.founders_post(new.player_id,'stars',v_usdt*100,v_usdt,'XTR',new.stars,new.charge_id,null,new.id,
    'Telegram Stars · '||v_usdt||' USDT',null,null);
  end if;
  update vvr.founders_access set enabled=false,changed_at=clock_timestamp(),changed_by=null where player_id=new.player_id and enabled;
 elsif new.status='refunded' then
  select * into credit from vvr.founders_ledger where order_id=new.id and kind='stars';
  if found and not exists(select from vvr.founders_ledger where reverses=credit.id) then
   -- Telegram has returned the Stars: the reversal never fails; it takes at most what is left after owner corrections.
   select red_cents into bal from vvr.founders_wallets where player_id=new.player_id for update;
   if least(credit.red_cents,bal)>0 then
    perform vvr.founders_post(new.player_id,'refund',-least(credit.red_cents,bal),-credit.usdt,null,null,null,credit.id,new.id,
     'Telegram Stars refund',null,null);
   else
    update vvr.founders_wallets set support_usdt=support_usdt-credit.usdt where player_id=new.player_id;
   end if;
  end if;
 end if;
 return new;
end;
$$;
create trigger founders_order_transition after update of status on vvr.stars_orders
 for each row when (new.sku like 'support-founders-%') execute function vvr.founders_order_transition();

/** S$s FOUNDERS section of the admin panel. Owner only (role owner, unlocked by password). */
create function public.vvr_founders_admin(p_actor uuid,p_command jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare v_role text:=vvr.require_admin(p_actor); v_action text:=p_command->>'kind'; c vvr.founders_controls;
 v_target uuid; v_op uuid; v_reason text; v_usdt numeric; v_red bigint; v_currency text; v_amount numeric; v_ref text;
 v_row vvr.founders_ledger; v_old vvr.founders_ledger; v_q text; v_flag boolean;
begin
 if v_role<>'owner' then raise exception 'founders_owner_required' using errcode='42501'; end if;
 if v_action is null or v_action not in ('state','find','global','rate','access','credit','reverse','correct') then
  raise exception 'founders_invalid_action' using errcode='22023';
 end if;
 select * into strict c from vvr.founders_controls where id for update;

 if v_action='global' then
  v_flag:=(p_command->>'enabled')::boolean;
  if v_flag is null then raise exception 'founders_invalid_switch' using errcode='22023'; end if;
  update vvr.founders_controls set enabled=v_flag,updated_at=clock_timestamp() where id;
  insert into vvr.admin_actions(actor_telegram,actor_role,kind,reason,args,result)
   select telegram_id,v_role,'founders_global','owner_switch',jsonb_build_object('enabled',v_flag),'{"status":"ok"}' from vvr.players where id=p_actor;
 elsif v_action='rate' then
  if jsonb_typeof(p_command->'starsPerUsdt')<>'number' or (p_command->>'starsPerUsdt')::numeric not between 10 and 1000
    or (p_command->>'starsPerUsdt')::numeric<>trunc((p_command->>'starsPerUsdt')::numeric) then
   raise exception 'founders_invalid_rate' using errcode='22023';
  end if;
  update vvr.founders_controls set stars_per_usdt=(p_command->>'starsPerUsdt')::integer,updated_at=clock_timestamp() where id;
  insert into vvr.admin_actions(actor_telegram,actor_role,kind,reason,args,result)
   select telegram_id,v_role,'founders_rate','owner_switch',jsonb_build_object('starsPerUsdt',p_command->'starsPerUsdt'),'{"status":"ok"}' from vvr.players where id=p_actor;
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
   if exists(select from vvr.founders_ledger l where l.currency=v_currency and l.payment_ref=v_ref and l.kind in ('stars','manual')) then
    return '{"status":"duplicate_payment"}';
   end if;
   v_row:=vvr.founders_post(v_target,'manual',(v_usdt*100)::bigint,v_usdt,v_currency,v_amount,v_ref,null,null,v_reason,p_actor,v_op);
  elsif v_action='reverse' then
   select * into v_old from vvr.founders_ledger where id=(p_command->>'entry')::bigint;
   if not found or v_old.kind not in ('stars','manual') then return '{"status":"unknown_entry"}'; end if;
   if exists(select from vvr.founders_ledger l where l.reverses=v_old.id) then return '{"status":"already_reversed"}'; end if;
   select w.red_cents into v_red from vvr.founders_wallets w where w.player_id=v_old.player_id for update;
   if v_red<v_old.red_cents then return jsonb_build_object('status','insufficient','red',vvr.founders_red_text(v_red)); end if;
   v_row:=vvr.founders_post(v_old.player_id,'refund',-v_old.red_cents,-v_old.usdt,null,null,null,v_old.id,null,v_reason,p_actor,v_op);
  else
   v_target:=(p_command->>'player')::uuid; v_red:=round((p_command->>'red')::numeric*100);
   if not exists(select from vvr.players where id=v_target) or v_red is null or v_red=0 or abs(v_red)>100000000 then
    raise exception 'founders_invalid_correction' using errcode='22023';
   end if;
   if v_red<0 and coalesce((select w.red_cents from vvr.founders_wallets w where w.player_id=v_target),0)+v_red<0 then
    return '{"status":"insufficient"}';
   end if;
   v_row:=vvr.founders_post(v_target,'correction',v_red,0,null,null,null,null,null,v_reason,p_actor,v_op);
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
 return jsonb_build_object('status','ok','enabled',c.enabled,'starsPerUsdt',c.stars_per_usdt,'tiers',to_jsonb(c.tiers),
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

revoke all on function vvr.founders_post(uuid,text,bigint,numeric,text,numeric,text,bigint,uuid,text,uuid,uuid),
 vvr.founders_precheck(vvr.stars_orders),vvr.founders_offer_open(uuid),vvr.founders_red_text(bigint),
 vvr.founders_order_transition(),vvr.founders_append_only() from public,anon,authenticated,service_role;
revoke all on function public.vvr_founders_state(uuid),public.vvr_founders_order(uuid,integer),public.vvr_founders_admin(uuid,jsonb),
 public.vvr_shipyard_precheck(uuid,text,int,text) from public,anon,authenticated,service_role;
grant execute on function public.vvr_founders_state(uuid),public.vvr_founders_order(uuid,integer),public.vvr_founders_admin(uuid,jsonb),
 public.vvr_shipyard_precheck(uuid,text,int,text) to service_role;
notify pgrst,'reload schema';
