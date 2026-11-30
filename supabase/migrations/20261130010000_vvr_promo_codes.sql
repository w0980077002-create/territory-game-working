-- Gift promo codes on top of administration mail (purely additive: no existing object changes).
-- The owner (or project lead) creates a code in the admin panel with a gift from the mail whitelist
-- (vvr.admin_gift_valid: never withdrawable red diamonds), a use limit and a validity window. A player enters
-- the code in Mail; the server checks it and puts an ordinary administration letter into that player's inbox,
-- which is claimed through the existing vvr_mail_claim and applied to the save once with its receipt.
-- One redemption per player and code; the limit is enforced under a row lock; failed attempts are throttled.

create table vvr.promo_codes (
 id uuid primary key default gen_random_uuid(),
 operation uuid not null unique,
 code text not null unique check (code ~ '^[A-Z0-9][A-Z0-9-]{2,22}[A-Z0-9]$'),
 subject text not null check (char_length(subject) between 1 and 80),
 body text not null check (char_length(body) between 1 and 1000),
 payload jsonb not null,
 max_uses integer not null check (max_uses between 1 and 1000000),
 uses integer not null default 0 check (uses>=0),
 starts_at timestamptz not null,
 expires_at timestamptz not null,
 mail_days integer not null check (mail_days between 1 and 90),
 active boolean not null default true,
 created_by text not null,
 created_at timestamptz not null default clock_timestamp(),
 check (expires_at>starts_at),
 check (uses<=max_uses)
);
create table vvr.promo_redemptions (
 code_id uuid not null references vvr.promo_codes(id),
 player_id uuid not null references vvr.players(id),
 mail_id uuid not null references vvr.admin_mail(id),
 redeemed_at timestamptz not null default clock_timestamp(),
 primary key (code_id,player_id)
);
create table vvr.promo_attempts (
 player_id uuid not null references vvr.players(id),
 at timestamptz not null default clock_timestamp()
);
create index promo_attempts_recent on vvr.promo_attempts(player_id,at);
alter table vvr.promo_codes enable row level security;
alter table vvr.promo_redemptions enable row level security;
alter table vvr.promo_attempts enable row level security;
revoke all on vvr.promo_codes,vvr.promo_redemptions,vvr.promo_attempts from public,anon,authenticated,service_role;

/** Codes are case-insensitive for players: spaces are dropped and letters upper-cased. */
create function vvr.promo_normal(p text)
returns text language sql immutable set search_path=pg_catalog as $$
 select upper(regexp_replace(coalesce(p,''),'\s','','g'))
$$;

/** Admin (owner or project lead): create a code. A retried operation returns the first result. */
create function public.vvr_admin_promo_create(p_actor uuid,p_operation uuid,p_code text,p_subject text,p_body text,
 p_payload jsonb,p_max_uses integer,p_days integer,p_mail_days integer default 14)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
 admin_role text:=vvr.require_admin(p_actor);
 actor text;row_code vvr.promo_codes;
 v_code text:=vvr.promo_normal(p_code);v_subject text:=btrim(coalesce(p_subject,''));v_body text:=btrim(coalesce(p_body,''));
begin
 if admin_role not in ('owner','project_lead') then raise exception 'owner_required' using errcode='42501'; end if;
 if p_operation is null or v_code !~ '^[A-Z0-9][A-Z0-9-]{2,22}[A-Z0-9]$' or char_length(v_subject) not between 1 and 80
  or char_length(v_body) not between 1 and 1000 or p_payload is null or p_payload='{}'::jsonb or not vvr.admin_gift_valid(p_payload)
  or coalesce(p_max_uses,0) not between 1 and 1000000 or coalesce(p_days,0) not between 1 and 365
  or coalesce(p_mail_days,14) not between 1 and 90 then
  raise exception 'invalid_promo' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('vvr.promo:'||p_operation::text,0));
 select * into row_code from vvr.promo_codes where operation=p_operation;
 if found then return jsonb_build_object('status','ok','id',row_code.id,'code',row_code.code,'repeated',true); end if;
 select telegram_id into actor from vvr.players where id=p_actor;
 begin
  insert into vvr.promo_codes(operation,code,subject,body,payload,max_uses,starts_at,expires_at,mail_days,created_by)
   values(p_operation,v_code,v_subject,v_body,p_payload,p_max_uses,clock_timestamp(),clock_timestamp()+make_interval(days=>p_days),
    coalesce(p_mail_days,14),actor)
   returning * into row_code;
 exception when unique_violation then raise exception 'promo_exists' using errcode='23505';
 end;
 insert into vvr.admin_actions(operation,actor_telegram,actor_role,kind,reason,args,result)
  values(p_operation,actor,admin_role,'promo_create',v_code,
   jsonb_build_object('payload',p_payload,'maxUses',p_max_uses,'days',p_days,'mailDays',coalesce(p_mail_days,14)),
   jsonb_build_object('status','ok','id',row_code.id));
 return jsonb_build_object('status','ok','id',row_code.id,'code',row_code.code);
end;
$$;

/** Admin (owner or project lead): switch a code off or back on. */
create function public.vvr_admin_promo_toggle(p_actor uuid,p_code uuid,p_active boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare admin_role text:=vvr.require_admin(p_actor);actor text;name text;
begin
 if admin_role not in ('owner','project_lead') then raise exception 'owner_required' using errcode='42501'; end if;
 update vvr.promo_codes set active=coalesce(p_active,false) where id=p_code returning code into name;
 if not found then raise exception 'unknown_promo' using errcode='22023'; end if;
 select telegram_id into actor from vvr.players where id=p_actor;
 insert into vvr.admin_actions(actor_telegram,actor_role,kind,reason,args,result)
  values(actor,admin_role,'promo_toggle',name,jsonb_build_object('id',p_code,'active',coalesce(p_active,false)),'{"status":"ok"}');
 return jsonb_build_object('status','ok','active',coalesce(p_active,false));
end;
$$;

/** Admin (any role): recent codes with how many players redeemed them. */
create function public.vvr_admin_promo_list(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare admin_role text:=vvr.require_admin(p_actor);
begin
 return (select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'code',c.code,'subject',c.subject,'payload',c.payload,
   'maxUses',c.max_uses,'uses',c.uses,'active',c.active,'startsAt',c.starts_at,'expiresAt',c.expires_at,'mailDays',c.mail_days,
   'createdAt',c.created_at,'by',c.created_by,
   'testUses',(select count(*) from vvr.promo_redemptions r where r.code_id=c.id and vvr.is_test_player(r.player_id)))
   order by c.created_at desc),'[]'::jsonb)
  from (select * from vvr.promo_codes order by created_at desc limit 50) c);
end;
$$;

/** Player: redeem a code. On success an administration letter with the gift is put into the player's inbox.
 * Wrong, expired, used-up and switched-off codes count as failed attempts: 8 within 15 minutes pause entry. */
create function public.vvr_promo_redeem(p_player uuid,p_code text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare v_code text:=vvr.promo_normal(p_code);row_code vvr.promo_codes;mail uuid;was uuid;fail text;
begin
 if not exists(select from vvr.players where id=p_player) then raise exception 'unknown_player' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('vvr.promo.player:'||p_player::text,0));
 if (select count(*) from vvr.promo_attempts where player_id=p_player and at>clock_timestamp()-interval '15 minutes')>=8 then
  return '{"status":"throttled"}';
 end if;
 if v_code !~ '^[A-Z0-9][A-Z0-9-]{2,22}[A-Z0-9]$' then fail:='unknown';
 else
  select * into row_code from vvr.promo_codes where promo_codes.code=v_code for update;
  if not found then fail:='unknown';
  else
   select mail_id into was from vvr.promo_redemptions where code_id=row_code.id and player_id=p_player;
   if found then return jsonb_build_object('status','already','mail',was); end if;
   fail:=case when not row_code.active then 'disabled' when row_code.starts_at>clock_timestamp() then 'not_started'
    when row_code.expires_at<=clock_timestamp() then 'expired' when row_code.uses>=row_code.max_uses then 'exhausted' end;
  end if;
 end if;
 if fail is not null then
  insert into vvr.promo_attempts(player_id) values(p_player);
  delete from vvr.promo_attempts where player_id=p_player and at<clock_timestamp()-interval '1 day';
  return jsonb_build_object('status',fail);
 end if;
 insert into vvr.admin_mail(operation,subject,body,payload,target,recipients,created_by,expires_at)
  values(gen_random_uuid(),row_code.subject,row_code.body,row_code.payload,'one',1,'promo:'||row_code.code,
   clock_timestamp()+make_interval(days=>row_code.mail_days))
  returning id into mail;
 insert into vvr.admin_mail_recipients(mail_id,player_id) values(mail,p_player);
 insert into vvr.promo_redemptions(code_id,player_id,mail_id) values(row_code.id,p_player,mail);
 update vvr.promo_codes set uses=uses+1 where id=row_code.id;
 return jsonb_build_object('status','ok','mail',mail,'subject',row_code.subject,'payload',row_code.payload);
end;
$$;

revoke all on function vvr.promo_normal(text) from public,anon,authenticated,service_role;
revoke all on function public.vvr_admin_promo_create(uuid,uuid,text,text,text,jsonb,integer,integer,integer),
 public.vvr_admin_promo_toggle(uuid,uuid,boolean),public.vvr_admin_promo_list(uuid),public.vvr_promo_redeem(uuid,text)
 from public,anon,authenticated,service_role;
grant execute on function public.vvr_admin_promo_create(uuid,uuid,text,text,text,jsonb,integer,integer,integer),
 public.vvr_admin_promo_toggle(uuid,uuid,boolean),public.vvr_admin_promo_list(uuid),public.vvr_promo_redeem(uuid,text)
 to service_role;
