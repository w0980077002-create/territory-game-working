-- The Monetag postback secret can live in Vault (name VVR_REWARDED_AD_SECRET) when Edge secrets cannot be set.
-- Only the server role reads it; the Edge function prefers its own environment value when one exists.
create function vvr.ad_secret()
returns text language plpgsql security definer set search_path=pg_catalog
as $$
begin
  if to_regclass('vault.decrypted_secrets') is null then
    return null;
  end if;
  return (select max(decrypted_secret) from vault.decrypted_secrets where name='VVR_REWARDED_AD_SECRET');
end;
$$;

create function public.vvr_ad_secret()
returns text language sql security invoker set search_path=pg_catalog
as $$ select vvr.ad_secret(); $$;

revoke all on function vvr.ad_secret(),public.vvr_ad_secret() from public,anon,authenticated,service_role;
grant execute on function vvr.ad_secret(),public.vvr_ad_secret() to service_role;
