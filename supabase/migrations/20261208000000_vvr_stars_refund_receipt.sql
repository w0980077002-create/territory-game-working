-- Owner refunds of gem and support orders survive a lost Telegram answer.
-- Before: no answer from refundStarPayment restored the order to «paid» and gave the gems back, although
-- Telegram may already have returned the Stars. Now the order stays «refunding» (gems held back) until
-- the signed refunded_payment receipt closes it, or the owner retries and Telegram answers.
-- Additive: two functions; no existing data changes.

/** Signed Telegram receipt for a non-ship, non-assortment order that an owner refund left in «refunding». */
create function public.vvr_stars_refunded(p_order uuid,p_telegram text,p_stars integer,p_charge text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare o vvr.stars_orders;
begin
 select s.* into o from vvr.stars_orders s join vvr.players p on p.id=s.player_id
  where s.id=p_order and s.sku not like 'ship-%' and s.charge_id=p_charge and s.stars=p_stars
    and p.telegram_id=p_telegram for update of s;
 if not found then return false; end if;
 if o.status='refunded' then return true; end if;
 if o.status<>'refunding' then return false; end if;
 update vvr.stars_orders set status='refunded',refunded_at=clock_timestamp() where id=o.id;
 insert into vvr.finance_ledger(kind,amount,unit,player_id,ref,note)
  values('stars_refund',-o.stars,'XTR',o.player_id,o.charge_id,o.sku||' · Telegram receipt');
 return true;
end;
$$;

/** The owner retries a refund whose Telegram answer was lost; the order stays «refunding». */
create function public.vvr_stars_refund_retry(p_actor uuid,p_order uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare admin_role text:=vvr.require_admin(p_actor); o vvr.stars_orders; telegram text;
begin
 if admin_role<>'owner' then raise exception 'owner_required' using errcode='42501'; end if;
 select * into o from vvr.stars_orders where id=p_order and status='refunding' for update;
 if not found then return '{"status":"not_refunding"}'; end if;
 select telegram_id into telegram from vvr.players where id=o.player_id;
 return jsonb_build_object('status','ok','telegram',telegram,'charge',o.charge_id,'stars',o.stars,'ship',o.sku like 'ship-%');
end;
$$;

revoke all on function public.vvr_stars_refunded(uuid,text,integer,text),public.vvr_stars_refund_retry(uuid,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.vvr_stars_refunded(uuid,text,integer,text),public.vvr_stars_refund_retry(uuid,uuid)
 to service_role;
