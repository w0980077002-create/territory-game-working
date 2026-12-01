-- Rewarded ads by place: Privileges keeps its 10 views whatever the other places use; every place has its own limit,
-- an unknown place gets nothing, each confirmed view counts once and receipts are numbered within their place.
begin;
-- A watched view: the game reports the SDK finished the show, then Monetag's paid postback arrives.
create function pg_temp.watched(a uuid,r text) returns boolean language sql security definer as $$
 select public.vvr_rewarded_ad_done((select player_id from vvr.rewarded_impressions where id=a),a) is not null
  and public.vvr_rewarded_ad_finish(a,r,true,null)
$$;
do $$
declare
 p uuid:=vvr.resolve_player('54001','Places');
 a uuid; i int; remaining jsonb; r jsonb;
begin
 update vvr.network_features set enabled=true where name='rewarded_ads';
 assert public.vvr_rewarded_ad_begin(p,'casino') is null, 'unknown place';
 assert public.vvr_rewarded_ad_left(p)=
  '{"privileges":10,"dragon":2,"pve":2,"daily":1,"forge":1,"companions":1,"horn":1,"wings":1,"dark":1}';
 -- Use up every other place first.
 for i in 1..2 loop
  assert pg_temp.watched(public.vvr_rewarded_ad_begin(p,'pve'),'pve-'||i);
  assert pg_temp.watched(public.vvr_rewarded_ad_begin(p,'dragon'),'dragon-'||i);
 end loop;
 assert public.vvr_rewarded_ad_begin(p,'pve') is null and public.vvr_rewarded_ad_begin(p,'dragon') is null;
 foreach r in array array['"daily"','"forge"','"companions"','"horn"','"wings"','"dark"']::jsonb[] loop
  a:=public.vvr_rewarded_ad_begin(p,r#>>'{}');
  assert a is not null;
  assert public.vvr_rewarded_ad_begin(p,r#>>'{}')=a, 'one open attempt per place';
  assert pg_temp.watched(a,'x-'||(r#>>'{}'));
  assert pg_temp.watched(a,'x-'||(r#>>'{}')), 'a repeated postback is answered, not counted again';
  assert public.vvr_rewarded_ad_begin(p,r#>>'{}') is null;
 end loop;
 -- Privileges still has all ten.
 assert (public.vvr_rewarded_ad_left(p)->>'privileges')::int=10;
 for i in 1..10 loop
  a:=public.vvr_rewarded_ad_begin(p);
  assert a is not null;
  assert pg_temp.watched(a,'priv-'||i);
 end loop;
 assert public.vvr_rewarded_ad_begin(p) is null and public.vvr_rewarded_ad_begin(p,'privileges') is null;
 remaining:=public.vvr_rewarded_ad_left(p);
 assert remaining='{"privileges":0,"dragon":0,"pve":0,"daily":0,"forge":0,"companions":0,"horn":0,"wings":0,"dark":0}', remaining::text;
 -- A late attempt over the limit is not confirmed; a receipt cannot be reused for another view.
 insert into vvr.rewarded_impressions(player_id,place) values(p,'forge') returning id into a;
 perform pg_temp.watched(a,'late');
 assert (select completed_on from vvr.rewarded_impressions where id=a) is null, 'over the limit nothing completes';
 assert (select count(*) from vvr.rewarded_impressions where player_id=p and completed_on is not null)=20;
 r:=public.vvr_rewarded_ad_receipts(p);
 assert jsonb_array_length(r)=20;
 assert (select array_agg((x->>'n')::int order by (x->>'n')::int) from jsonb_array_elements(r) x where x->>'place'='privileges')='{1,2,3,4,5,6,7,8,9,10}';
 assert (select array_agg((x->>'n')::int order by (x->>'n')::int) from jsonb_array_elements(r) x where x->>'place'='pve')='{1,2}';
 assert not has_function_privilege('anon','public.vvr_rewarded_ad_begin(uuid,text)','EXECUTE');
 assert not has_function_privilege('authenticated','public.vvr_rewarded_ad_left(uuid)','EXECUTE');
 -- Switched off, nothing begins.
 update vvr.network_features set enabled=false where name='rewarded_ads';
 assert public.vvr_rewarded_ad_begin(vvr.resolve_player('54002','Other'),'pve') is null;
end $$;
rollback;
