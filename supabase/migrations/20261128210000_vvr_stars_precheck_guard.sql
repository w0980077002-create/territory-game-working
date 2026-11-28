-- B5 hardening: pre_checkout re-checks the sale itself, not only the order row. An invoice link
-- outlives the moment it was issued, so without this an old link stays payable after the owner
-- closes sales or retires an offer, and two unpaid links for one tier both carry the first-purchase
-- bonus. Same 15-minute window as the shipyard and assortment checks.
create or replace function public.vvr_stars_precheck(p_order uuid,p_telegram text,p_stars integer)
returns boolean language plpgsql stable security definer set search_path=pg_catalog
as $$
declare o vvr.stars_orders; offer vvr.stars_offers;
begin
 select s.* into o from vvr.stars_orders s join vvr.players p on p.id=s.player_id
  where s.id=p_order and s.status='pending' and p.telegram_id=p_telegram and s.stars=p_stars;
 if not found or o.created_at<=clock_timestamp()-interval '15 minutes' then return false; end if;
 select * into offer from vvr.stars_offers where sku=o.sku and active;
 if not found or offer.stars<>o.stars then return false; end if;
 if not exists(select from vvr.admin_access where player_id=o.player_id)
   and (offer.kind='test' or not vvr.network_allowed(o.player_id,'stars_shop')) then return false; end if;
 -- The doubled first purchase is honoured only while no other order of this tier has been paid.
 if o.gems>offer.gems and exists(select from vvr.stars_orders s where s.player_id=o.player_id and s.sku=o.sku
   and s.id<>o.id and s.status in ('paid','refunding')) then return false; end if;
 return true;
end;
$$;
revoke all on function public.vvr_stars_precheck(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.vvr_stars_precheck(uuid,text,integer) to service_role;
notify pgrst,'reload schema';
