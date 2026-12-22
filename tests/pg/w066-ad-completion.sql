-- A view counts only with both confirmations: Monetag's postback (paid or unpaid) and the game's SDK-finished report.
begin;
do $$
declare
 p uuid:=vvr.resolve_player('55001','Completion');
 q uuid:=vvr.resolve_player('55002','Other');
 a uuid; b uuid; s jsonb; st jsonb;
begin
 update vvr.network_features set enabled=true where name='rewarded_ads';
 -- Postback first, then the SDK report: an unpaid (non_valued) view is rewarded.
 s:=public.vvr_rewarded_ad_start(p,'forge'); a:=(s->>'attempt')::uuid;
 assert s->>'status'='ok';
 assert public.vvr_rewarded_ad_finish(a,'monetag:'||a,false,null), 'postback accepted';
 assert (select completed_on from vvr.rewarded_impressions where id=a) is null, 'a postback alone gives nothing';
 assert public.vvr_rewarded_ad_receipts(p)='[]';
 assert public.vvr_rewarded_ad_done(q,a)='unknown', 'another player cannot report this view';
 assert public.vvr_rewarded_ad_done(p,a)='given';
 assert public.vvr_rewarded_ad_done(p,a)='given', 'a repeated report changes nothing';
 assert public.vvr_rewarded_ad_finish(a,'monetag:'||a,true,0.0123), 'a repeated postback (click) is answered';
 assert (select valued from vvr.rewarded_impressions where id=a), 'a later paid event marks the view paid';
 assert not public.vvr_rewarded_ad_finish(a,'monetag:other',true,null), 'another receipt for the same attempt';
 assert jsonb_array_length(public.vvr_rewarded_ad_receipts(p))=1;
 -- The daily limit of a place (forge: three) refuses the next start; the two extra views leave the statistics below alone.
 insert into vvr.rewarded_impressions(player_id,place,completed_on,provider_receipt)
  select p,'forge',(clock_timestamp() at time zone 'UTC')::date,'qa-limit-'||n from generate_series(1,2) n;
 assert public.vvr_rewarded_ad_start(p,'forge')->>'status'='limit';
 delete from vvr.rewarded_impressions where provider_receipt like 'qa-limit-%';
 -- SDK report first, then the postback: completes on the postback.
 s:=public.vvr_rewarded_ad_start(p,'pve'); a:=(s->>'attempt')::uuid;
 assert public.vvr_rewarded_ad_done(p,a)='waiting', 'the SDK report alone gives nothing';
 assert public.vvr_rewarded_ad_receipts(p)->1 is null;
 assert public.vvr_rewarded_ad_finish(a,'monetag:'||a,false,null);
 assert (select completed_on from vvr.rewarded_impressions where id=a) is not null;
 -- A postback for a show the SDK did not finish (closed, error) is never counted.
 s:=public.vvr_rewarded_ad_start(p,'pve'); a:=(s->>'attempt')::uuid;
 assert public.vvr_rewarded_ad_finish(a,'monetag:'||a,false,null);
 -- One attempt at a time: a second start right after an unfinished one is refused.
 update vvr.rewarded_impressions set postback_at=null,provider_receipt=null where id=a;
 assert public.vvr_rewarded_ad_start(p,'dark')->>'status'='busy';
 update vvr.rewarded_impressions set created_at=clock_timestamp()-interval '11 minutes' where id=a;
 -- Expired attempts: neither report nor postback counts.
 assert public.vvr_rewarded_ad_done(p,a)='expired';
 assert not public.vvr_rewarded_ad_finish(a,'monetag:late',true,null);
 assert (select completed_on from vvr.rewarded_impressions where id=a) is null;
 -- After the busy window a new attempt starts.
 s:=public.vvr_rewarded_ad_start(p,'dark'); b:=(s->>'attempt')::uuid;
 assert s->>'status'='ok' and b<>a;
 assert public.vvr_rewarded_ad_start(p,'casino')->>'status'='unknown_place';
 -- Statistics keep paid and unpaid apart.
 st:=public.vvr_ad_stats(1);
 assert (select sum((x->>'rewarded')::int) from jsonb_array_elements(st) x)=2, st::text;
 assert (select sum((x->>'rewardedNonValued')::int) from jsonb_array_elements(st) x)=1, st::text;
 assert (select sum((x->>'rewardedValued')::int) from jsonb_array_elements(st) x)=1, st::text;
 assert (select sum((x->>'revenue')::numeric) from jsonb_array_elements(st) x)=0.0123, st::text;
 -- Switched off: nothing starts; rights stay with the server role.
 update vvr.network_features set enabled=false where name='rewarded_ads';
 assert public.vvr_rewarded_ad_start(q,'pve')->>'status'='off';
 assert not has_function_privilege('anon','public.vvr_rewarded_ad_done(uuid,uuid)','EXECUTE');
 assert not has_function_privilege('authenticated','public.vvr_ad_stats(integer)','EXECUTE');
end $$;
rollback;
