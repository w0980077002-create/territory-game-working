-- Ad revenue report and device outcomes (ТЗ14). Isolated database only.
\set ON_ERROR_STOP on
do $$
declare o uuid:=vvr.resolve_player('78'||(random()*1e8)::bigint,'Ads owner'); p uuid:=vvr.resolve_player('79'||(random()*1e8)::bigint,'Ads player');
 a1 uuid:=gen_random_uuid(); a2 uuid:=gen_random_uuid(); a3 uuid:=gen_random_uuid(); r jsonb; d jsonb; w0 jsonb;
begin
 -- One owner per database (unique role): reuse the one an earlier test made.
 insert into vvr.admin_access(player_id,role) values(o,'owner') on conflict do nothing;
 select player_id into o from vvr.admin_access where role='owner';
 insert into vvr.admin_credentials(player_id,login,password_hash,unlocked_until)
  values(o,'adsowner',extensions.crypt('x',extensions.gen_salt('bf',4)),clock_timestamp()+interval '1 hour')
  on conflict (player_id) do update set unlocked_until=excluded.unlocked_until;
 -- No price from the network yet: revenue is null («нет данных»), not zero.
 insert into vvr.rewarded_impressions(id,player_id,place,created_at,postback_at,valued,price,client_done_at,completed_on,provider_receipt)
  values(a1,p,'horn',clock_timestamp()-interval '1 hour',clock_timestamp()-interval '1 hour',true,null,clock_timestamp()-interval '1 hour',
   current_date,'monetag:'||a1),
        (a2,p,'horn',clock_timestamp()-interval '1 hour',clock_timestamp()-interval '1 hour',true,null,null,null,'monetag:'||a2);
 r:=public.vvr_ad_report(o,'all');
 d:=r->'periods'->'day';
 if (d->>'attempts')::int<2 or d->'revenue'<>'null'::jsonb or (d->>'priced')::int<>0 then raise exception 'no-price day %',d; end if;
 if (d->>'confirmedNotRewarded')::int<1 then raise exception 'confirmed without reward not counted %',d; end if;
 -- With a price: revenue is the sum of the prices the network sent.
 w0:=public.vvr_ad_report(o,'all')->'periods'->'week';
 insert into vvr.rewarded_impressions(id,player_id,place,created_at,postback_at,valued,price,provider_receipt)
  values(a3,p,'wings',clock_timestamp()-interval '2 days',clock_timestamp()-interval '2 days',true,0.0125,'monetag:'||a3);
 d:=public.vvr_ad_report(o,'all')->'periods'->'week';
 if coalesce((d->>'revenue')::numeric,0)-coalesce((w0->>'revenue')::numeric,0)<>0.0125
  or (d->>'priced')::int-(w0->>'priced')::int<>1 then raise exception 'priced week %',d; end if;
 if (public.vvr_ad_report(o,'all')->'periods'->'day'->>'priced')::int<>0 then raise exception 'day must not include the 2-day-old price'; end if;
 -- Device outcomes: the player's own attempt only; the first answer stays, «late_done» may follow «stalled».
 if public.vvr_rewarded_ad_outcome(p,a2,'stalled',90)<>'ok' then raise exception 'stalled not stored'; end if;
 if public.vvr_rewarded_ad_outcome(p,a2,'done',10)<>'ignored' then raise exception 'outcome overwritten'; end if;
 if public.vvr_rewarded_ad_outcome(p,a2,'late_done',120)<>'ok' then raise exception 'late_done refused'; end if;
 if public.vvr_rewarded_ad_outcome(o,a1,'done',30)<>'ignored' then raise exception 'foreign attempt accepted'; end if;
 if (public.vvr_ad_report(o,'all')->'periods'->'day'->'outcomes'->>'lateDone')::int<1 then raise exception 'outcome not reported'; end if;
 -- Only an unlocked admin may read the report.
 begin perform public.vvr_ad_report(p,'all'); raise exception 'player read the report';
 exception when insufficient_privilege then null; end;
 if has_function_privilege('anon','public.vvr_ad_report(uuid,text)','execute')
  or has_function_privilege('anon','public.vvr_rewarded_ad_outcome(uuid,uuid,text,integer)','execute') then
  raise exception 'anon can call ad functions'; end if;
end$$;
-- Gateway branch (needs the token set up by the direct gateway block): the device outcome reaches the player's attempt.
do $$
declare tok text:=current_setting('t.valid',true); p uuid; a uuid:=gen_random_uuid();
begin
 if coalesce(tok,'')='' then return; end if;
 p:=current_setting('t.player')::uuid;
 insert into vvr.rewarded_impressions(id,player_id,place,provider_receipt) values(a,p,'horn','monetag:'||a);
 if public.vvr_direct(tok,'ad_outcome',jsonb_build_object('attempt',a,'outcome','not_shown','seconds',4.7))<>'"ok"'::jsonb
  then raise exception 'gateway outcome not stored'; end if;
 if (select client_outcome||client_seconds from vvr.rewarded_impressions where id=a)<>'not_shown4' then raise exception 'gateway stored wrong values'; end if;
 begin perform public.vvr_direct(tok,'ad_outcome',jsonb_build_object('attempt',a,'outcome','paid','seconds',1));
  raise exception 'bad outcome accepted';
 exception when others then if sqlstate<>'PT400' then raise; end if; end;
end$$;
\echo 'ok ad revenue'
