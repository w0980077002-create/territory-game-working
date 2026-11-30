-- Administration mail: messages and gifts sent by hand from the admin panel (to one player, a list of
-- Telegram IDs, players active in the last 7 days, or everyone). The server keeps the letter and who claimed
-- it; the game applies the gift to the save with its own receipt, as for world boss letters, so a claim can
-- never grant twice. Withdrawable (backed) red diamonds are not a mail resource and cannot be sent.
-- Test accounts (admins and players marked by hand) can be shown apart from real players in analytics.

create table vvr.test_players (
 player_id uuid primary key references vvr.players(id),
 marked_by text not null,
 marked_at timestamptz not null default clock_timestamp()
);
create table vvr.admin_mail (
 id uuid primary key default gen_random_uuid(),
 operation uuid not null unique,
 subject text not null check (char_length(subject) between 1 and 80),
 body text not null check (char_length(body) between 1 and 1000),
 payload jsonb not null,
 target text not null check (target in ('one','list','active','all')),
 recipients integer not null default 0,
 created_by text not null,
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null
);
create table vvr.admin_mail_recipients (
 mail_id uuid not null references vvr.admin_mail(id),
 player_id uuid not null references vvr.players(id),
 claimed_at timestamptz,
 primary key (mail_id,player_id)
);
create index admin_mail_inbox on vvr.admin_mail_recipients(player_id,mail_id);
alter table vvr.test_players enable row level security;
alter table vvr.admin_mail enable row level security;
alter table vvr.admin_mail_recipients enable row level security;
revoke all on vvr.test_players,vvr.admin_mail,vvr.admin_mail_recipients from public,anon,authenticated,service_role;

/** Test accounts: everyone with admin access plus players marked in the panel. */
create function vvr.is_test_player(p_player uuid)
returns boolean language sql stable set search_path=pg_catalog as $$
 select exists(select from vvr.test_players where player_id=p_player) or exists(select from vvr.admin_access where player_id=p_player)
$$;

/** Gift whitelist: positive whole amounts with sane caps; anything else (red diamonds included) is rejected. */
create function vvr.admin_gift_valid(p jsonb)
returns boolean language plpgsql immutable set search_path=pg_catalog as $$
declare k text;v jsonb;caps constant jsonb:='{"gold":1000000000,"gems":100000,"chaosite":100000,"horn":1000,"tokens":100000}';
 nested constant jsonb:='{"res":["seal","shard","ess"],"mats":["ice","harbor","forest","peaks","limes","ember"]}';
 inner_k text;inner_v jsonb;
begin
 if jsonb_typeof(p) is distinct from 'object' then return false; end if;
 for k,v in select * from jsonb_each(p) loop
  if caps ? k then
   if jsonb_typeof(v)<>'number' or v::numeric<>trunc(v::numeric) or v::numeric<1 or v::numeric>(caps->>k)::numeric then return false; end if;
  elsif nested ? k then
   if jsonb_typeof(v)<>'object' or v='{}'::jsonb then return false; end if;
   for inner_k,inner_v in select * from jsonb_each(v) loop
    if not (nested->k) ? inner_k or jsonb_typeof(inner_v)<>'number' or inner_v::numeric<>trunc(inner_v::numeric)
     or inner_v::numeric<1 or inner_v::numeric>100000 then return false; end if;
   end loop;
  else return false;
  end if;
 end loop;
 return true;
end;
$$;

/** Admin: send a letter. Mass sends (active, all) need the owner or project lead. Retried operations return the first result. */
create function public.vvr_admin_mail_send(p_actor uuid,p_operation uuid,p_target text,p_telegram text[],
 p_subject text,p_body text,p_payload jsonb,p_days integer default 30)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
 admin_role text:=vvr.require_admin(p_actor);
 actor text;mail vvr.admin_mail;sent integer;
 subject text:=btrim(coalesce(p_subject,''));body text:=btrim(coalesce(p_body,''));
begin
 if p_operation is null or p_target not in ('one','list','active','all') or char_length(subject) not between 1 and 80
  or char_length(body) not between 1 and 1000 or not vvr.admin_gift_valid(coalesce(p_payload,'{}'))
  or coalesce(p_days,30) not between 1 and 90 then
  raise exception 'invalid_admin_mail' using errcode='22023';
 end if;
 if p_target in ('active','all') and admin_role not in ('owner','project_lead') then
  raise exception 'owner_required' using errcode='42501';
 end if;
 if p_target in ('one','list') and (p_telegram is null or cardinality(p_telegram) not between 1 and case p_target when 'one' then 1 else 500 end
  or exists(select from unnest(p_telegram) t where t !~ '^[1-9][0-9]{0,15}$')) then
  raise exception 'invalid_recipients' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('vvr.admin_mail:'||p_operation::text,0));
 select * into mail from vvr.admin_mail where operation=p_operation;
 if found then return jsonb_build_object('status','ok','id',mail.id,'sent',mail.recipients,'repeated',true); end if;
 select telegram_id into actor from vvr.players where id=p_actor;
 insert into vvr.admin_mail(operation,subject,body,payload,target,created_by,expires_at)
  values(p_operation,subject,body,coalesce(p_payload,'{}'),p_target,actor,clock_timestamp()+make_interval(days=>coalesce(p_days,30)))
  returning * into mail;
 insert into vvr.admin_mail_recipients(mail_id,player_id)
  select mail.id,p.id from vvr.players p
  where case p_target
   when 'all' then true
   when 'active' then exists(select from vvr.analytics_events e where e.player_id=p.id and e.at>clock_timestamp()-interval '7 days')
   else p.telegram_id=any(p_telegram) end
  on conflict do nothing;
 get diagnostics sent=row_count;
 if sent=0 then raise exception 'no_recipients' using errcode='22023'; end if;
 update vvr.admin_mail set recipients=sent where id=mail.id;
 insert into vvr.admin_actions(operation,actor_telegram,actor_role,kind,reason,args,result)
  values(p_operation,actor,admin_role,'mail',subject,
   jsonb_build_object('target',p_target,'payload',coalesce(p_payload,'{}'),'telegram',coalesce(to_jsonb(p_telegram),'[]'::jsonb)),
   jsonb_build_object('status','ok','sent',sent));
 return jsonb_build_object('status','ok','id',mail.id,'sent',sent);
end;
$$;

/** Admin: recent letters with how many recipients already claimed them. */
create function public.vvr_admin_mail_history(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare admin_role text:=vvr.require_admin(p_actor);
begin
 return (select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'subject',m.subject,'target',m.target,'payload',m.payload,
   'recipients',m.recipients,'claimed',(select count(*) from vvr.admin_mail_recipients r where r.mail_id=m.id and r.claimed_at is not null),
   'createdAt',m.created_at,'expiresAt',m.expires_at,'by',m.created_by) order by m.created_at desc),'[]'::jsonb)
  from (select * from vvr.admin_mail order by created_at desc limit 30) m);
end;
$$;

/** Player: letters from the administration that have not expired (claimed ones stay visible as read). */
create function public.vvr_mail_inbox(p_player uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'subject',m.subject,'body',m.body,'payload',m.payload,
   'createdAt',m.created_at,'expiresAt',m.expires_at,'claimed',r.claimed_at is not null) order by m.created_at desc),'[]'::jsonb)
 from vvr.admin_mail_recipients r join vvr.admin_mail m on m.id=r.mail_id
 where r.player_id=p_player and m.expires_at>clock_timestamp()
$$;

/** Player: claim a letter once. A repeated claim returns the same gift so the game can finish applying it;
 * the save's own receipt keeps it from being granted twice. */
create function public.vvr_mail_claim(p_player uuid,p_mail uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare row_mail vvr.admin_mail;was timestamptz;
begin
 select m.* into row_mail from vvr.admin_mail m join vvr.admin_mail_recipients r on r.mail_id=m.id
  where m.id=p_mail and r.player_id=p_player;
 if not found then return '{"status":"unknown"}'; end if;
 select claimed_at into was from vvr.admin_mail_recipients where mail_id=p_mail and player_id=p_player for update;
 if was is null and row_mail.expires_at<=clock_timestamp() then return '{"status":"expired"}'; end if;
 if was is null then update vvr.admin_mail_recipients set claimed_at=clock_timestamp() where mail_id=p_mail and player_id=p_player; end if;
 return jsonb_build_object('status',case when was is null then 'ok' else 'already' end,'id',row_mail.id,'payload',row_mail.payload);
end;
$$;

/** Admin: player list with search (name or Telegram ID) and filters, newest activity first. */
create function public.vvr_admin_players(p_actor uuid,p_query text default null,p_filter text default 'all',p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare admin_role text:=vvr.require_admin(p_actor);q text:=nullif(btrim(coalesce(p_query,'')),'');
begin
 if coalesce(p_filter,'all') not in ('all','real','test','sanctioned','paying') or coalesce(p_offset,0) not between 0 and 100000 then
  raise exception 'invalid_filter' using errcode='22023';
 end if;
 return (select coalesce(jsonb_agg(to_jsonb(y) order by y.last_seen desc nulls last,y.created desc),'[]'::jsonb) from (
  select * from (
   select p.id,p.telegram_id as telegram,p.display_name as name,p.created_at as created,
    (select max(at) from vvr.analytics_events e where e.player_id=p.id) as last_seen,
    (select max((data->>'stage')::int) from vvr.analytics_events e where e.player_id=p.id and kind='stage') as stage,
    coalesce((select balance from vvr.wallets w where w.player_id=p.id and w.resource='paid_gems'),0) as paid_gems,
    vvr.is_test_player(p.id) as test,
    (select count(*) from vvr.network_sanctions s where s.player_id=p.id and (s.expires_at is null or s.expires_at>clock_timestamp())) as sanctions,
    exists(select from vvr.premium_purchase_orders o where o.player_id=p.id) as paying
   from vvr.players p
   where q is null or p.telegram_id=q or p.display_name ilike '%'||replace(replace(q,'%',''),'_','')||'%') x
  where case coalesce(p_filter,'all') when 'real' then not x.test when 'test' then x.test when 'sanctioned' then x.sanctions>0
   when 'paying' then x.paying else true end
  order by x.last_seen desc nulls last,x.created desc
  offset coalesce(p_offset,0) limit 50) y);
end;
$$;

/** Admin: mark or unmark a test account (analytics only; nothing in the player's save changes). */
create function public.vvr_admin_mark_test(p_actor uuid,p_player uuid,p_test boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare admin_role text:=vvr.require_admin(p_actor);actor text;
begin
 if not exists(select from vvr.players where id=p_player) then raise exception 'unknown_player' using errcode='22023'; end if;
 select telegram_id into actor from vvr.players where id=p_actor;
 if p_test then insert into vvr.test_players(player_id,marked_by) values(p_player,actor) on conflict do nothing;
 else delete from vvr.test_players where player_id=p_player; end if;
 insert into vvr.admin_actions(actor_telegram,actor_role,kind,reason,args,result)
  values(actor,admin_role,'test_account',case when p_test then 'mark' else 'unmark' end,jsonb_build_object('player',p_player),'{"status":"ok"}');
 return jsonb_build_object('status','ok','test',vvr.is_test_player(p_player));
end;
$$;

revoke all on function vvr.is_test_player(uuid),vvr.admin_gift_valid(jsonb) from public,anon,authenticated,service_role;
revoke all on function public.vvr_admin_mail_send(uuid,uuid,text,text[],text,text,jsonb,integer),public.vvr_admin_mail_history(uuid),
 public.vvr_mail_inbox(uuid),public.vvr_mail_claim(uuid,uuid),public.vvr_admin_players(uuid,text,text,integer),
 public.vvr_admin_mark_test(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.vvr_admin_mail_send(uuid,uuid,text,text[],text,text,jsonb,integer),public.vvr_admin_mail_history(uuid),
 public.vvr_mail_inbox(uuid),public.vvr_mail_claim(uuid,uuid),public.vvr_admin_players(uuid,text,text,integer),
 public.vvr_admin_mark_test(uuid,uuid,boolean) to service_role;
-- Analytics report with a scope (real players by default, test accounts, or all) and rewarded ad counts.
-- A new function next to the existing vvr_analytics_report(uuid,int), which is left untouched (purely additive).
create function public.vvr_analytics_report_scoped(p_actor uuid,p_days int default 14,p_scope text default 'real')
returns jsonb language plpgsql stable security definer set search_path=pg_catalog
as $$
declare
 admin_role text:=vvr.require_admin(p_actor);
 since timestamptz:=clock_timestamp()-make_interval(days=>least(greatest(coalesce(p_days,14),1),90));
 result jsonb;
begin
 if coalesce(p_scope,'real') not in ('real','test','all') then raise exception 'invalid_scope' using errcode='22023'; end if;
 -- Real players by default: admins and accounts marked as test are counted apart; history is kept.
 with ev as (
  select e.* from vvr.analytics_events e
  where coalesce(p_scope,'real')='all' or (coalesce(p_scope,'real')='test')=vvr.is_test_player(e.player_id)
 ), firsts as (
  select distinct on (player_id) player_id,session_id,at as first_at,coalesce(data->>'source','direct') as source
  from ev where kind='enter' and (data->>'first')::boolean
  order by player_id,at
 ), cohort as (select * from firsts where first_at>=since),
 first_session as (
  select c.player_id,c.first_at,greatest(
   coalesce(extract(epoch from max(e.at)-min(e.at)),0),
   coalesce(max((e.data->>'seconds')::numeric) filter (where e.kind='session'),0)) as seconds
  -- A Mini App can stay open in the background for days: only the first two hours describe the first session.
  from cohort c join ev e on e.player_id=c.player_id and e.session_id=c.session_id
   and e.at<c.first_at+interval '2 hours'
  group by c.player_id,c.first_at
 ), returns as (
  select c.player_id,c.first_at,
   bool_or(e.at::date=c.first_at::date+1) as d1,bool_or(e.at::date=c.first_at::date+7) as d7
  from cohort c join ev e on e.player_id=c.player_id and e.kind='enter'
  group by c.player_id,c.first_at
 )
 select jsonb_build_object(
  'days',extract(day from clock_timestamp()-since)::int,
  'newPlayers',(select count(*) from cohort),
  'funnel',(select jsonb_build_object('m5',count(*) filter (where seconds>=300),'m15',count(*) filter (where seconds>=900),
    'm30',count(*) filter (where seconds>=1800)) from first_session),
  'd1',(select jsonb_build_object('eligible',count(*),'returned',count(*) filter (where d1)) from returns
    where first_at::date+1<current_date),
  'd7',(select jsonb_build_object('eligible',count(*),'returned',count(*) filter (where d7)) from returns
    where first_at::date+7<current_date),
  -- New players by acquisition source: how many stayed 5 minutes and came back the next day.
  'sources',(select coalesce(jsonb_agg(jsonb_build_object('source',source,'players',n,'m5',m5,'d1Eligible',d1e,'d1',d1) order by n desc),'[]'::jsonb) from (
    select c.source,count(*) n,count(*) filter (where f.seconds>=300) m5,
     count(*) filter (where c.first_at::date+1<current_date) d1e,
     count(*) filter (where c.first_at::date+1<current_date and r.d1) d1
    from cohort c left join first_session f using (player_id) left join returns r using (player_id)
    group by 1 order by 2 desc limit 20) s),
  'activePlayers',(select count(distinct player_id) from ev where at>=since),
  'battles',(select coalesce(jsonb_object_agg(mode,jsonb_build_object('count',n,'wins',w)),'{}'::jsonb) from (
    select data->>'mode' mode,count(*) n,count(*) filter (where (data->>'win')::boolean) w
    from ev where kind='battle' and at>=since group by 1) b),
  'purchases',(select coalesce(jsonb_agg(jsonb_build_object('sku',sku,'currency',currency,'count',n,'total',total) order by n desc),'[]'::jsonb) from (
    select data->>'sku' sku,data->>'currency' currency,count(*) n,sum((data->>'price')::numeric) total
    from ev where kind='purchase' and at>=since group by 1,2 order by 3 desc limit 20) p),
  'scope',coalesce(p_scope,'real'),
  -- Rewarded ads: started views and provider-confirmed views in the period.
  'ads',(select jsonb_build_object('started',count(*),'confirmed',count(*) filter (where i.provider_receipt is not null),'players',count(distinct i.player_id))
    from vvr.rewarded_impressions i where i.created_at>=since and (coalesce(p_scope,'real')='all' or (coalesce(p_scope,'real')='test')=vvr.is_test_player(i.player_id))),
  'errors',(select coalesce(jsonb_agg(jsonb_build_object('code',code,'count',n,'players',players,'example',example) order by n desc),'[]'::jsonb) from (
    select data->>'code' code,count(*) n,count(distinct player_id) players,max(data->>'message') example
    from ev where kind='error' and at>=since group by 1 order by 2 desc limit 10) r)
 ) into result;
 return result;
end;
$$;
revoke all on function public.vvr_analytics_report_scoped(uuid,int,text) from public,anon,authenticated,service_role;
grant execute on function public.vvr_analytics_report_scoped(uuid,int,text) to service_role;
notify pgrst,'reload schema';
