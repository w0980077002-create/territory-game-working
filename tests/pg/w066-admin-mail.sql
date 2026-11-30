begin;
do $$
declare
  owner_id uuid := vvr.resolve_player('30001','Mail owner');
  operator_id uuid := vvr.resolve_player('30002','Mail operator');
  a uuid := vvr.resolve_player('30003','Mail A');
  b uuid := vvr.resolve_player('30004','Mail B');
  op uuid := gen_random_uuid();
  r jsonb; mail uuid; n int;
begin
  delete from vvr.admin_access where role in ('owner','operator');
  insert into vvr.admin_access(player_id,role) values(owner_id,'owner'),(operator_id,'operator');
  insert into vvr.admin_credentials(player_id,login,password_hash,unlocked_until) values
   (owner_id,'mailowner',extensions.crypt('x',extensions.gen_salt('bf',4)),clock_timestamp()+interval '1 hour'),
   (operator_id,'mailop',extensions.crypt('x',extensions.gen_salt('bf',4)),clock_timestamp()+interval '1 hour')
   on conflict (player_id) do update set unlocked_until=excluded.unlocked_until;
  insert into vvr.analytics_events(player_id,session_id,kind,at,data) values(a,gen_random_uuid(),'enter',clock_timestamp(),'{}');
  assert not has_function_privilege('anon','public.vvr_mail_claim(uuid,uuid)','EXECUTE');
  assert not has_function_privilege('authenticated','public.vvr_admin_mail_send(uuid,uuid,text,text[],text,text,jsonb,integer)','EXECUTE');
  set local role service_role;

  -- A player is not an admin.
  begin perform public.vvr_admin_mail_send(a,gen_random_uuid(),'one',array['30004'],'Hi','Text','{}'); raise exception 'player sent mail';
  exception when insufficient_privilege then null; end;
  -- Withdrawable red diamonds and unknown keys are not gifts; amounts are positive whole numbers.
  foreach r in array array['{"redDiamonds":1}','{"gold":1.5}','{"gold":0}','{"res":{"seal":2,"gold":1}}','{"mats":{}}']::jsonb[] loop
   begin perform public.vvr_admin_mail_send(owner_id,gen_random_uuid(),'one',array['30003'],'Hi','Text',r); raise exception 'bad gift accepted: %',r;
   exception when invalid_parameter_value then null; end;
  end loop;
  -- Mass sends need the owner.
  begin perform public.vvr_admin_mail_send(operator_id,gen_random_uuid(),'all',null,'Hi','Text','{}'); raise exception 'operator mass mail';
  exception when insufficient_privilege then null; end;

  -- Active players (7 days): only A. The same operation is idempotent.
  r:=public.vvr_admin_mail_send(owner_id,op,'active',null,'Weekly gift','Thanks for playing','{"gold":5000,"gems":30,"res":{"seal":1},"mats":{"ice":10}}');
  assert r->>'status'='ok' and (r->>'sent')::int=1, r::text;
  mail:=(r->>'id')::uuid;
  assert (public.vvr_admin_mail_send(owner_id,op,'active',null,'Weekly gift','Thanks for playing','{"gold":5000}')->>'repeated')::boolean;
  reset role;assert (select recipients from vvr.admin_mail where id=mail)=1;set local role service_role;
  assert jsonb_array_length(public.vvr_mail_inbox(b))=0;
  assert jsonb_array_length(public.vvr_mail_inbox(a))=1;

  -- Claim once; a repeat returns the same gift as 'already'; strangers get nothing.
  assert public.vvr_mail_claim(b,mail)->>'status'='unknown';
  r:=public.vvr_mail_claim(a,mail);
  assert r->>'status'='ok' and (r->'payload'->>'gold')::int=5000, r::text;
  assert public.vvr_mail_claim(a,mail)->>'status'='already';
  assert (public.vvr_mail_inbox(a)->0->>'claimed')::boolean;

  -- A list of Telegram IDs; unknown IDs are skipped, none known is an error.
  r:=public.vvr_admin_mail_send(operator_id,gen_random_uuid(),'list',array['30003','30004','99999'],'Fix','Compensation','{"chaosite":10}');
  assert (r->>'sent')::int=2, r::text;
  begin perform public.vvr_admin_mail_send(owner_id,gen_random_uuid(),'one',array['99999'],'Hi','Text','{}'); raise exception 'nobody';
  exception when invalid_parameter_value then null; end;
  -- Expired letters cannot be claimed.
  reset role;update vvr.admin_mail set expires_at=clock_timestamp()-interval '1 second' where id=(r->>'id')::uuid;set local role service_role;
  assert public.vvr_mail_claim(b,(r->>'id')::uuid)->>'status'='expired';
  -- History and the action journal.
  assert jsonb_array_length(public.vvr_admin_mail_history(owner_id))>=2;
  reset role;assert (select count(*) from vvr.admin_actions where kind='mail')>=2;set local role service_role;

  -- Test accounts: admins count as test; marking moves a player out of real analytics.
  assert exists(select from jsonb_array_elements(public.vvr_admin_players(owner_id,'30001','test')) x where x->>'telegram'='30001');
  assert public.vvr_admin_mark_test(owner_id,a,true)->>'test'='true';
  assert exists(select from jsonb_array_elements(public.vvr_admin_players(owner_id,'30003','test')));
  assert not exists(select from jsonb_array_elements(public.vvr_admin_players(owner_id,'30003','real')));
  assert (public.vvr_analytics_report_scoped(owner_id,7,'test')->>'activePlayers')::int>=1;
  n:=(public.vvr_analytics_report_scoped(owner_id,7,'real')->>'activePlayers')::int;
  assert public.vvr_admin_mark_test(owner_id,a,false)->>'test'='false';
  assert (public.vvr_analytics_report_scoped(owner_id,7,'real')->>'activePlayers')::int=n+1;
  assert public.vvr_analytics_report_scoped(owner_id,7,'all') ? 'ads';
end $$;
rollback;
