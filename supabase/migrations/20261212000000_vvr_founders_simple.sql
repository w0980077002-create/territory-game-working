-- S$s FOUNDERS, simpler for the owner: find a player by game name, Telegram @username or numeric ID; see the name,
-- avatar and red balance; credit a number of red diamonds with a reason. Payment details (currency, amount, payment id)
-- become optional; a payment id, when given, is still counted once. Balances, the journal and the Shipyard are not touched.

-- Telegram @username and avatar URL, as Telegram signs them in the Mini App launch data. Written at login, read only by
-- the owner's FOUNDERS search. Players who have not opened the game since this change have no row yet.
create table vvr.player_telegram (
 player_id uuid primary key references vvr.players(id),
 username text check(username ~ '^[A-Za-z0-9_]{4,32}$'),
 photo_url text check(photo_url ~ '^https://t\.me/[^[:space:]"''<>\\]{1,255}$'),
 updated_at timestamptz not null default clock_timestamp()
);
create index player_telegram_username on vvr.player_telegram(lower(username));
alter table vvr.player_telegram enable row level security;
revoke all on vvr.player_telegram from public,anon,authenticated,service_role;

-- Manual credit: red diamonds and the reason are required; payment details are optional (an amount needs its currency).
-- 1 red = 1 USDT, so usdt always equals the red diamonds credited.
alter table vvr.founders_ledger drop constraint founders_ledger_check;
alter table vvr.founders_ledger add constraint founders_ledger_manual check(kind<>'manual' or (red_cents>0 and usdt*100=red_cents
 and reverses is null and (amount is null or currency is not null)));
-- One payment is counted once, whatever the currency written next to it.
drop index vvr.founders_payment_once;
create unique index founders_payment_once on vvr.founders_ledger(lower(payment_ref)) where kind='manual' and payment_ref is not null;

/** Login: keep the Telegram @username and avatar current (only when they change) and return the FOUNDERS state. */
create function public.vvr_login_profile(p_player uuid,p_username text,p_photo text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare v_user text:=case when p_username ~ '^[A-Za-z0-9_]{4,32}$' then p_username end;
 v_photo text:=case when p_photo ~ '^https://t\.me/[^[:space:]"''<>\\]{1,255}$' then p_photo end;
begin
 if v_user is null and v_photo is null then
  delete from vvr.player_telegram where player_id=p_player;
 else
  insert into vvr.player_telegram(player_id,username,photo_url) values(p_player,v_user,v_photo)
   on conflict (player_id) do update set username=excluded.username,photo_url=excluded.photo_url,updated_at=clock_timestamp()
   where (player_telegram.username,player_telegram.photo_url) is distinct from (excluded.username,excluded.photo_url);
 end if;
 return public.vvr_founders_state(p_player);
end;
$$;

create or replace function public.vvr_founders_admin(p_actor uuid,p_command jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare v_role text:=vvr.require_admin(p_actor); v_action text:=p_command->>'kind'; c vvr.founders_controls;
 v_target uuid; v_op uuid; v_reason text; v_red bigint; v_currency text; v_amount numeric; v_ref text;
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
   -- Red diamonds (2 decimals). `usdt` is the same number under its earlier name.
   v_target:=(p_command->>'player')::uuid; v_red:=round(coalesce(p_command->>'red',p_command->>'usdt')::numeric*100);
   v_currency:=nullif(p_command->>'currency',''); v_ref:=nullif(btrim(p_command->>'paymentRef'),''); v_amount:=(p_command->>'amount')::numeric;
   if not exists(select from vvr.players where id=v_target) or v_red is null or v_red<1 or v_red>100000000
     or (v_currency is not null and v_currency not in ('USDT','TON','XTR')) or (v_amount is not null and (v_amount<=0 or v_amount>1e12 or v_currency is null))
     or (v_ref is not null and char_length(v_ref)>200) then
    raise exception 'founders_invalid_credit' using errcode='22023';
   end if;
   if v_ref is not null and exists(select from vvr.founders_ledger l where lower(l.payment_ref)=lower(v_ref) and l.kind='manual') then
    return '{"status":"duplicate_payment"}';
   end if;
   v_row:=vvr.founders_post(v_target,'manual',v_red,v_red/100.0,v_currency,v_amount,v_ref,null,v_reason,p_actor,v_op);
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
  -- One box: game name (part of it), @username (start of it, with or without @) or the exact numeric Telegram ID.
  v_q:=btrim(coalesce(p_command->>'query',''));
  if char_length(v_q) not between 1 and 64 then raise exception 'founders_invalid_query' using errcode='22023'; end if;
  return jsonb_build_object('status','ok','players',coalesce((select jsonb_agg(to_jsonb(r) - 'rank') from (
   select p.id player,p.display_name name,p.telegram_id telegram,t.username,t.photo_url photo,
    vvr.founders_red_text(coalesce(w.red_cents,0)) red,coalesce(a.enabled,false) access,
    case when p.telegram_id=v_q then 0 when lower(t.username)=lower(ltrim(v_q,'@')) then 1 when lower(p.display_name)=lower(v_q) then 2 else 3 end rank
   from vvr.players p left join vvr.player_telegram t on t.player_id=p.id
    left join vvr.founders_wallets w on w.player_id=p.id left join vvr.founders_access a on a.player_id=p.id
   where p.telegram_id=v_q
    or (char_length(ltrim(v_q,'@'))>0 and lower(t.username) like replace(replace(replace(lower(ltrim(v_q,'@')),'\','\\'),'%','\%'),'_','\_')||'%')
    or (left(v_q,1)<>'@' and p.display_name ilike '%'||replace(replace(replace(v_q,'\','\\'),'%','\%'),'_','\_')||'%')
   order by rank,p.display_name limit 20) r),'[]'::jsonb));
 end if;

 select * into strict c from vvr.founders_controls where id;
 return jsonb_build_object('status','ok','enabled',c.enabled,
  'totalRed',vvr.founders_red_text((select coalesce(sum(red_cents),0) from vvr.founders_wallets)::bigint),
  'totalUsdt',(select coalesce(sum(support_usdt),0) from vvr.founders_wallets)::text,
  'founders',(select count(*) from vvr.founders_wallets where red_cents>0),
  'players',coalesce((select jsonb_agg(to_jsonb(r) order by r.access desc,r.cents desc) from (
   select p.id player,p.display_name name,p.telegram_id telegram,t.username,t.photo_url photo,
    vvr.founders_red_text(coalesce(w.red_cents,0)) red,coalesce(w.red_cents,0) cents,
    coalesce(w.support_usdt,0)::text usdt,coalesce(a.enabled,false) access
   from vvr.players p left join vvr.player_telegram t on t.player_id=p.id
    left join vvr.founders_wallets w on w.player_id=p.id left join vvr.founders_access a on a.player_id=p.id
   where w.player_id is not null or a.enabled limit 200) r),'[]'::jsonb),
  'journal',coalesce((select jsonb_agg(to_jsonb(j) order by j.id desc) from (
   select l.id,l.kind,vvr.founders_red_text(abs(l.red_cents)) red,l.red_cents<0 debit,l.usdt::text usdt,l.currency,l.amount::text amount,
    l.payment_ref ref,l.reverses,l.reason,l.created_at at,p.display_name name,p.telegram_id telegram,t.username,
    exists(select from vvr.founders_ledger x where x.reverses=l.id) reversed
   from vvr.founders_ledger l join vvr.players p on p.id=l.player_id left join vvr.player_telegram t on t.player_id=p.id
   order by l.id desc limit 100) j),'[]'::jsonb));
end;
$$;

revoke all on function public.vvr_login_profile(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.vvr_login_profile(uuid,text,text) to service_role;
notify pgrst,'reload schema';
