begin;
do $$
declare
  owner_id uuid := vvr.resolve_player('31001','Promo owner');
  operator_id uuid := vvr.resolve_player('31002','Promo operator');
  a uuid := vvr.resolve_player('31003','Promo A');
  b uuid := vvr.resolve_player('31004','Promo B');
  c uuid := vvr.resolve_player('31005','Promo C');
  op uuid := gen_random_uuid();
  r jsonb; code_id uuid; mail uuid; i int;
begin
  delete from vvr.admin_access where role in ('owner','operator');
  insert into vvr.admin_access(player_id,role) values(owner_id,'owner'),(operator_id,'operator');
  insert into vvr.admin_credentials(player_id,login,password_hash,unlocked_until) values
   (owner_id,'promoowner',extensions.crypt('x',extensions.gen_salt('bf',4)),clock_timestamp()+interval '1 hour'),
   (operator_id,'promoop',extensions.crypt('x',extensions.gen_salt('bf',4)),clock_timestamp()+interval '1 hour')
   on conflict (player_id) do update set unlocked_until=excluded.unlocked_until;
  assert not has_function_privilege('anon','public.vvr_promo_redeem(uuid,text)','EXECUTE');
  assert not has_function_privilege('authenticated','public.vvr_admin_promo_create(uuid,uuid,text,text,text,jsonb,integer,integer,integer)','EXECUTE');
  set local role service_role;

  -- Only the owner (or project lead) creates codes; players and operators cannot.
  begin perform public.vvr_admin_promo_create(a,gen_random_uuid(),'HACK','S','B','{"gold":1}',10,7); raise exception 'player created a code';
  exception when insufficient_privilege then null; end;
  begin perform public.vvr_admin_promo_create(operator_id,gen_random_uuid(),'HACK','S','B','{"gold":1}',10,7); raise exception 'operator created a code';
  exception when insufficient_privilege then null; end;
  -- The gift is the mail whitelist: no red diamonds, no empty gift; the code format and limits are checked.
  foreach r in array array['{"redDiamonds":1}','{}','{"gold":0}','{"gold":1.5}']::jsonb[] loop
   begin perform public.vvr_admin_promo_create(owner_id,gen_random_uuid(),'GOOD1','S','B',r,10,7); raise exception 'bad gift accepted: %',r;
   exception when invalid_parameter_value then null; end;
  end loop;
  begin perform public.vvr_admin_promo_create(owner_id,gen_random_uuid(),'A B!','S','B','{"gold":1}',10,7); raise exception 'bad code';
  exception when invalid_parameter_value then null; end;
  begin perform public.vvr_admin_promo_create(owner_id,gen_random_uuid(),'GOOD1','S','B','{"gold":1}',0,7); raise exception 'zero uses';
  exception when invalid_parameter_value then null; end;

  -- Create: lower case is normalised; a retried operation returns the same code; a duplicate name is refused.
  r:=public.vvr_admin_promo_create(owner_id,op,' vik-ing2026 ','Подарок','Спасибо!','{"gold":5000,"res":{"seal":2}}',2,7,14);
  assert r->>'status'='ok' and r->>'code'='VIK-ING2026', r::text;
  code_id:=(r->>'id')::uuid;
  assert (public.vvr_admin_promo_create(owner_id,op,'VIK-ING2026','Подарок','Спасибо!','{"gold":5000}',2,7)->>'repeated')::boolean;
  begin perform public.vvr_admin_promo_create(owner_id,gen_random_uuid(),'Vik-Ing2026','S','B','{"gold":1}',5,7); raise exception 'duplicate';
  exception when unique_violation then null; end;

  -- Redeem: an administration letter with the gift appears in the inbox and is claimed through ordinary mail.
  r:=public.vvr_promo_redeem(a,'vik-ing 2026');
  assert r->>'status'='ok' and (r->'payload'->>'gold')::int=5000, r::text;
  mail:=(r->>'mail')::uuid;
  assert (select count(*) from jsonb_array_elements(public.vvr_mail_inbox(a)) x where (x->>'id')::uuid=mail)=1;
  assert jsonb_array_length(public.vvr_mail_inbox(b))=0;
  assert public.vvr_mail_claim(a,mail)->>'status'='ok';
  assert public.vvr_mail_claim(a,mail)->>'status'='already';
  -- Once per player: a repeat returns the same letter and does not use the limit up.
  r:=public.vvr_promo_redeem(a,'VIK-ING2026');
  assert r->>'status'='already' and (r->>'mail')::uuid=mail, r::text;
  -- The limit: two uses, the third player gets 'exhausted'.
  assert public.vvr_promo_redeem(b,'VIK-ING2026')->>'status'='ok';
  assert public.vvr_promo_redeem(c,'VIK-ING2026')->>'status'='exhausted';
  reset role;assert (select uses from vvr.promo_codes where id=code_id)=2;set local role service_role;

  -- Switched off, expired and unknown codes give nothing.
  r:=public.vvr_admin_promo_create(owner_id,gen_random_uuid(),'WINTER','Зима','Текст','{"gems":30}',100,7);
  assert public.vvr_admin_promo_toggle(owner_id,(r->>'id')::uuid,false)->>'active'='false';
  assert public.vvr_promo_redeem(c,'winter')->>'status'='disabled';
  begin perform public.vvr_admin_promo_toggle(operator_id,(r->>'id')::uuid,true); raise exception 'operator toggled';
  exception when insufficient_privilege then null; end;
  assert public.vvr_admin_promo_toggle(owner_id,(r->>'id')::uuid,true)->>'active'='true';
  reset role;update vvr.promo_codes set expires_at=clock_timestamp()-interval '1 second',starts_at=clock_timestamp()-interval '2 days'
   where id=(r->>'id')::uuid;set local role service_role;
  assert public.vvr_promo_redeem(c,'WINTER')->>'status'='expired';
  assert public.vvr_promo_redeem(c,'NOPE')->>'status'='unknown';
  assert public.vvr_promo_redeem(c,'x')->>'status'='unknown';

  -- Throttle: 8 failed attempts in 15 minutes pause entry, even for a valid code.
  r:=public.vvr_admin_promo_create(owner_id,gen_random_uuid(),'LATER','S','B','{"chaosite":5}',10,7);
  for i in 1..4 loop perform public.vvr_promo_redeem(c,'WRONG'||i); end loop;
  assert public.vvr_promo_redeem(c,'LATER')->>'status'='throttled';
  assert public.vvr_promo_redeem(b,'LATER')->>'status'='ok';

  -- The list (any admin role) and the action journal.
  assert jsonb_array_length(public.vvr_admin_promo_list(operator_id))>=3;
  assert (select (x->>'uses')::int from jsonb_array_elements(public.vvr_admin_promo_list(owner_id)) x where x->>'code'='VIK-ING2026')=2;
  begin perform public.vvr_admin_promo_list(a); raise exception 'player listed codes';
  exception when insufficient_privilege then null; end;
  reset role;
  assert (select count(*) from vvr.admin_actions where kind='promo_create')>=3;
  assert (select count(*) from vvr.admin_actions where kind='promo_toggle')>=2;
end $$;
rollback;
