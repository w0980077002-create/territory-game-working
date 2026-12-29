#!/usr/bin/env bash
set -euo pipefail
container="vvr-w066-qa-$$"
results=$(mktemp -d)
cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
  rm -rf "$results"
}
trap cleanup EXIT
docker run --rm -d --name "$container" --network none -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine >/dev/null
# The image's temporary initialization server listens on a Unix socket only.
ready=false
for attempt in $(seq 1 40); do
  if docker exec "$container" pg_isready -q -h 127.0.0.1; then ready=true; break; fi
  sleep 1
done
if [[ "$ready" != true ]]; then
  docker logs "$container" >&2
  exit 1
fi
pg() { docker exec -i "$container" psql -Xq -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres "$@"; }
pg -c 'create role anon; create role authenticated; create role service_role;'
for file in supabase/migrations/*.sql; do pg -1 < "$file"; done
pg < tests/pg/w066-community.sql
pg < tests/pg/w066-snapshots.sql
pg < tests/pg/w066-personal-gear.sql
pg < tests/pg/w066-equipment.sql
pg < tests/pg/w066-market-professions.sql
pg < tests/pg/w066-arena-scores.sql
pg < tests/pg/w066-arena-rooms.sql
pg < tests/pg/w066-arena-railway.sql
pg < tests/pg/w066-arena-potions.sql
pg < tests/pg/w066-arena-consumables.sql
pg < tests/pg/w066-admin-access.sql
pg < tests/pg/w066-admin-password.sql
pg < tests/pg/w066-analytics.sql
pg < tests/pg/w066-admin-mail.sql
pg < tests/pg/w066-promo-codes.sql
pg < tests/pg/w066-founders.sql
pg < tests/pg/w066-founders-simple.sql
pg < tests/pg/w066-founders-1000.sql
pg < tests/pg/w066-faction-week.sql
# FOUNDERS 1000 at the edge: 999 Founders, then two players finish the first boss at the same moment.
# Exactly one more title (place 1000), the other is place 1001; the counter stops at 1000.
pg <<'SQL'
insert into vvr.test_players(player_id,marked_by) select id,'qa' from vvr.players on conflict do nothing;
update vvr.network_features set enabled=true where name='founders_1000';
do $$declare i int; p uuid;begin
 for i in 1..1001 loop
  p:=vvr.resolve_player((7900000+i)::text,'Edge '||i);
  insert into vvr.campaign_boss_attempts(player_id,client_attempt,hero,seed,started_at,checked_at,verified_at)
   values(p,gen_random_uuid(),'ranger',i,now(),now(),case when i<=999 then now()-interval '1 day'+make_interval(secs=>i) end);
 end loop;end$$;
SQL
finish_edge() {
  pg -At -v telegram="$1" <<'SQL'
select id from vvr.players where telegram_id=:'telegram' \gset
begin;
update vvr.campaign_boss_attempts set verified_at=clock_timestamp() where player_id=:'id' and verified_at is null;
select pg_sleep(0.2);
commit;
set role service_role;
select public.vvr_founders_state(:'id')#>>'{first1000,count}';
SQL
}
finish_edge 7901000 > "$results/edge-a" & first=$!
finish_edge 7901001 > "$results/edge-b" & second=$!
wait "$first"; wait "$second"
test "$(pg -At -c "select string_agg(public.vvr_founders_state(id)#>>'{first1000,founder}',',' order by telegram_id) from vvr.players where telegram_id in ('7901000','7901001')" | tr ',' '\n' | sort | tr '\n' ' ')" = "false true "
test "$(pg -At -c "select public.vvr_founders_state(id)#>>'{first1000,count}' from vvr.players where telegram_id='7900001'")" = 1000
pg -c "update vvr.network_features set enabled=false where name='founders_1000'; insert into vvr.test_players(player_id,marked_by) select id,'qa' from vvr.players on conflict do nothing;"
# Two players redeem a single-use promo code at the same moment: exactly one gets the letter.
pg <<'SQL'
do $$declare o uuid:=vvr.resolve_player('31101','Race lead');begin
 -- Scratch cluster: earlier steps already have an owner, so the race uses the project lead role (it may create codes too).
 delete from vvr.admin_access where role='project_lead' and player_id<>o;
 insert into vvr.admin_access(player_id,role) values(o,'project_lead') on conflict (player_id) do update set role='project_lead';
 insert into vvr.admin_credentials(player_id,login,password_hash,unlocked_until)
  values(o,'raceowner',extensions.crypt('x',extensions.gen_salt('bf',4)),clock_timestamp()+interval '1 hour')
  on conflict (player_id) do update set unlocked_until=excluded.unlocked_until;
 perform vvr.resolve_player('31102','Race A');perform vvr.resolve_player('31103','Race B');
 perform public.vvr_admin_promo_create(o,gen_random_uuid(),'RACE1','S','B','{"gold":1}',1,1);end$$;
SQL
redeem_promo() {
  pg -At -v telegram="$1" <<'SQL'
select id from vvr.players where telegram_id=:'telegram' \gset
set role service_role;
select public.vvr_promo_redeem(:'id','RACE1')->>'status';
SQL
}
redeem_promo 31102 > "$results/promo-a" & first=$!
redeem_promo 31103 > "$results/promo-b" & second=$!
wait "$first"
wait "$second"
test "$(sort "$results/promo-a" "$results/promo-b")" = "$(printf 'exhausted\nok')"
test "$(pg -At -c "select uses from vvr.promo_codes where code='RACE1'")" = 1
pg < tests/pg/w066-stars.sql
pg < tests/pg/w066-stars-refund-receipt.sql
# The owner presses «refund» twice at once, then the Telegram receipt and the owner's finish arrive together:
# the gems are held back once, the order is refunded once, one ledger entry.
pg <<'SQL'
do $$declare o uuid; b uuid:=vvr.resolve_player('48101','Refund race buyer'); r jsonb;begin
 select player_id into o from vvr.admin_access where role='owner' limit 1;
 if o is null then o:=vvr.resolve_player('48100','Refund race owner'); insert into vvr.admin_access(player_id,role) values(o,'owner'); end if;
 insert into vvr.admin_credentials(player_id,login,password_hash,unlocked_until)
  values(o,'refundrace',extensions.crypt('x',extensions.gen_salt('bf',4)),clock_timestamp()+interval '1 hour')
  on conflict (player_id) do update set unlocked_until=excluded.unlocked_until;
 update vvr.network_features set enabled=true where name='stars_shop';
 r:=public.vvr_stars_order(b,'gems-100');
 perform public.vvr_stars_paid((r->>'order')::uuid,'48101',(r->>'stars')::int,'refund-race-charge');
end$$;
SQL
refund_sql() { pg -At -v call="$1" <<'SQL'
select o.id as order, o.stars, a.player_id as owner from vvr.stars_orders o, vvr.admin_access a
 where o.charge_id='refund-race-charge' and a.role='owner' limit 1 \gset
set role service_role;
select case :'call' when 'begin' then public.vvr_shipyard_refund_begin(:'owner',:'order')->>'status'
 when 'finish' then public.vvr_stars_refund_finish(:'owner',:'order',true)->>'status'
 else public.vvr_stars_refunded(:'order','48101',:stars,'refund-race-charge')::text end;
SQL
}
gems_before=$(pg -At -c "select balance from vvr.wallets w join vvr.players p on p.id=w.player_id where p.telegram_id='48101' and resource='paid_gems'")
refund_sql begin > "$results/refund-a" & first=$!
refund_sql begin > "$results/refund-b" & second=$!
wait "$first"; wait "$second"
test "$(sort "$results/refund-a" "$results/refund-b")" = "$(printf 'not_paid\nok')"
refund_sql receipt > "$results/refund-a" & first=$!
refund_sql finish > "$results/refund-b" & second=$!
wait "$first"; wait "$second"
test "$(pg -At -c "select status from vvr.stars_orders where charge_id='refund-race-charge'")" = refunded
test "$(pg -At -c "select count(*) from vvr.finance_ledger where kind='stars_refund' and ref='refund-race-charge'")" = 1
test "$(pg -At -c "select $gems_before-balance from vvr.wallets w join vvr.players p on p.id=w.player_id where p.telegram_id='48101' and resource='paid_gems'")" = "$(pg -At -c "select gems from vvr.stars_orders where charge_id='refund-race-charge'")"
# Later scenarios add their own owner: remove the one this race created.
pg -c "delete from vvr.admin_credentials where player_id in (select id from vvr.players where telegram_id='48100'); delete from vvr.admin_access where player_id in (select id from vvr.players where telegram_id='48100');"
pg < tests/pg/w066-shipyard.sql
pg -c "update vvr.network_features set enabled=true where name='premium_shop';"
pg < tests/pg/w066-premium-wallet.sql
pg < tests/pg/w066-assortment.sql
pg < tests/pg/w066-shop2.sql
pg < tests/pg/w066-measures.sql
pg < tests/pg/w066-checkout-cancel.sql
pg < tests/pg/w066-first-entry.sql
pg < tests/pg/w066-ad-places.sql
pg < tests/pg/w066-ad-completion.sql
pg <<'SQL'
select vvr.resolve_player('84682','Premium purchase race') as player \gset
select public.vvr_premium_credit(:'player','11111111-aaaa-4111-8111-111111111111',10);
SQL
buy_premium() {
  pg -At -v operation="$1" <<'SQL'
select id from vvr.players where telegram_id='84682' \gset
set role service_role;
select public.vvr_premium_wallet(:'id',:'operation','horn-10')->>'status';
SQL
}
buy_premium '11111111-aaaa-4111-8111-111111111112' > "$results/premium-buy-a" & first=$!
buy_premium '11111111-aaaa-4111-8111-111111111113' > "$results/premium-buy-b" & second=$!
wait "$first"
wait "$second"
test "$(sort "$results/premium-buy-a" "$results/premium-buy-b")" = "$(printf 'insufficient\nok')"
pg <<'SQL'
do $$
declare player uuid:=(select id from vvr.players where telegram_id='84682');
begin
 assert (select count(*) from vvr.premium_purchase_orders where player_id=player)=1;
 assert (select balance from vvr.wallets where player_id=player and resource='horn')=10;
end;
$$;
update vvr.network_features set enabled=false where name='premium_shop';
SQL
pg <<'SQL'
insert into vvr.arena_publishers values('railway',repeat('9',64))
 on conflict(name) do update set token_hash=excluded.token_hash;
select vvr.resolve_player('84621','Arena purchase race') as player \gset
insert into vvr.wallets(player_id,resource,balance) values(:'player','gold',72);
SQL
buy_arena() {
  pg -At -v operation="$1" <<'SQL'
set role service_role;
select public.vvr_arena_consumables(repeat('9',64),'84621','Arena purchase race',:'operation',1,36,'tear')->>'status';
SQL
}
buy_arena '11111111-bbbb-4111-9111-111111111111' > "$results/arena-buy-a" & first=$!
buy_arena '11111111-bbbb-4111-9111-111111111111' > "$results/arena-buy-b" & second=$!
wait "$first"
wait "$second"
test "$(cat "$results/arena-buy-a" "$results/arena-buy-b")" = "$(printf 'ok\nok')"
buy_arena '22222222-bbbb-4222-9222-222222222222' > "$results/arena-buy-a" & first=$!
buy_arena '33333333-bbbb-4333-9333-333333333333' > "$results/arena-buy-b" & second=$!
wait "$first"
wait "$second"
test "$(sort "$results/arena-buy-a" "$results/arena-buy-b")" = "$(printf 'insufficient\nok')"
pg <<'SQL'
do $$
declare result jsonb:=public.vvr_arena_consumables(repeat('9',64),'84621','Arena purchase race');
begin
 assert result->'issued'->>'tear'='2' and result->>'gold'='0';
end;
$$;
SQL
pg < tests/pg/w066-guild-rosters.sql
pg < tests/pg/w066-guild-boss-quests.sql
pg < tests/pg/w066-brotherhood.sql
pg < tests/pg/w066-campaign-proof.sql
pg < tests/pg/w066-brotherhood-ledger.sql
pg < tests/pg/w066-brotherhood-solo.sql
pg < tests/pg/w066-referrals.sql
pg < tests/pg/w066-backed-red.sql
pg < tests/pg/w066-red-economy.sql
pg < tests/pg/w066-game-red.sql
# Game red diamonds: two devices trade the same 20 reds at once (one seal), and two claims race (one credit).
pg <<'SQL'
select vvr.resolve_player('86410','Red race') as player \gset
insert into vvr.test_players(player_id,marked_by) values(:'player','qa');
select public.vvr_game_red(:'player','state');
update vvr.game_red_accounts set levels='{5}',stored=0,last_at=statement_timestamp()-interval '4 hours' where player_id=:'player';
select public.vvr_game_red(:'player','claim',gen_random_uuid())->>'balance';
update vvr.game_red_accounts set last_at=statement_timestamp()-interval '3 hours' where player_id=:'player';
SQL
red_race() {
  pg -At -v action="$1" -v body="$2" <<'SQL'
select id from vvr.players where telegram_id='86410' \gset
set role service_role;
select public.vvr_game_red(:'id',:'action',gen_random_uuid(),:'body')->>'result';
SQL
}
red_race seal '{"count":1}' > "$results/red-seal-a" & first=$!
red_race seal '{"count":1}' > "$results/red-seal-b" & second=$!
wait "$first"
wait "$second"
test "$(sort "$results/red-seal-a" "$results/red-seal-b")" = "$(printf 'insufficient\nok')"
red_race claim '{}' > "$results/red-claim-a" & first=$!
red_race claim '{}' > "$results/red-claim-b" & second=$!
wait "$first"
wait "$second"
test "$(sort "$results/red-claim-a" "$results/red-claim-b")" = "$(printf 'nothing\nok')"
pg <<'SQL'
do $$
declare player uuid:=(select id from vvr.players where telegram_id='86410');
begin
 assert (select balance from vvr.game_red_accounts where player_id=player)=15;
 assert (select count(*) from vvr.game_red_journal where player_id=player and kind='seal')=1;
 assert (select count(*) from vvr.game_red_journal where player_id=player and kind='claim')=2;
 assert (select sum(delta) from vvr.game_red_journal where player_id=player)=15;
end;
$$;
SQL
pg < tests/pg/w066-season-rollover.sql
pg < tests/pg/w066-world-boss-daily.sql
pg < tests/pg/w066-reminders.sql
pg <<'SQL'
select vvr.resolve_player('79811','Proof race inviter') as inviter \gset
select public.vvr_resolve_referred_player('79812','Proof race invitee',:'inviter') as invitee \gset
update vvr.referrals set confirmed_at=clock_timestamp()-interval '1 min' where invitee_id=:'invitee';
select public.vvr_campaign_boss_begin(:'invitee',gen_random_uuid(),'berserker');
update vvr.campaign_boss_attempts set started_at=clock_timestamp()-interval '15 sec' where player_id=:'invitee';
SQL
finish_campaign() {
  pg -At <<'SQL'
select b.id as ticket,b.player_id as actor from vvr.campaign_boss_attempts b
  join vvr.players p on p.id=b.player_id where p.telegram_id='79812' \gset
set role service_role;
select public.vvr_campaign_boss_finish(:'actor',:'ticket',370)->>'status';
SQL
}
pg <<'SQL'
select b.id as ticket,b.player_id as actor from vvr.campaign_boss_attempts b
  join vvr.players p on p.id=b.player_id where p.telegram_id='79812' \gset
set role service_role;
select public.vvr_campaign_boss_check(:'actor',:'ticket')->>'status';
SQL
finish_campaign > "$results/campaign-a" & first=$!
finish_campaign > "$results/campaign-b" & second=$!
wait "$first"
wait "$second"
test "$(cat "$results/campaign-a" "$results/campaign-b")" = "$(printf 'verified\nverified')"
pg <<'SQL'
do $$
begin
 assert (select count(*)=2 from vvr.brotherhood_awards a join vvr.players p on p.id=a.invitee_id
  where p.telegram_id='79812' and a.kind='welcome');
end;
$$;
SQL
pg <<'SQL'
select vvr.resolve_player('79411','Concurrency inviter') as inviter \gset
select public.vvr_resolve_referred_player('79412','Concurrency friend',:'inviter') as invitee \gset
insert into vvr.brotherhood_awards(invitee_id,recipient_id,kind,tier,payload)
  select :'invitee',:'invitee','welcome',1,rewards#>'{welcome,invitee}' from vvr.brotherhood_settings;
SQL
claim_brotherhood() {
  pg -At <<'SQL'
select a.id as award,a.recipient_id as player from vvr.brotherhood_awards a
  join vvr.players p on p.id=a.recipient_id where p.telegram_id='79412' \gset
set role service_role;
select public.vvr_brotherhood_claim(:'player',:'award');
SQL
}
claim_brotherhood > "$results/brotherhood-a" & first=$!
claim_brotherhood > "$results/brotherhood-b" & second=$!
wait "$first"
wait "$second"
cmp "$results/brotherhood-a" "$results/brotherhood-b"
pg <<'SQL'
do $$
declare recipient uuid := (select id from vvr.players where telegram_id='79412');
begin
  assert (select count(*) from vvr.resource_receipts where source_kind='brotherhood' and player_id=recipient)=6;
  assert (select balance from vvr.wallets where resource='horn' and player_id=recipient)=20;
end;
$$;
SQL
register_referral() {
  pg -At -v inviter="$1" <<'SQL'
select id from vvr.players where telegram_id=:'inviter' \gset
set role service_role;
select public.vvr_resolve_referred_player('79207','Simultaneous referral',:'id');
SQL
}
register_referral 79201 > "$results/referral-a" & first=$!
register_referral 79202 > "$results/referral-b" & second=$!
wait "$first"
wait "$second"
cmp "$results/referral-a" "$results/referral-b"
award_referral() {
  pg -At <<'SQL'
select vvr.issue_referral_reward(id,'gold',11) from vvr.players where telegram_id='79207';
SQL
}
award_referral > "$results/reward-a" & first=$!
award_referral > "$results/reward-b" & second=$!
wait "$first"
wait "$second"
test "$(sort "$results/reward-a" "$results/reward-b")" = "$(printf 'f\nt')"
pg <<'SQL'
do $$
declare invitee uuid := (select id from vvr.players where telegram_id='79207');
begin
  assert (select count(*) from vvr.players where telegram_id='79207')=1;
  assert (select count(*) from vvr.referrals where invitee_id=invitee)=1;
  assert (select count(*) from vvr.resource_receipts where source_kind='referral' and source_id=invitee)=1;
  assert (select receipt.player_id=r.inviter_id and receipt.amount=11
    from vvr.resource_receipts receipt join vvr.referrals r on r.invitee_id=receipt.source_id
    where receipt.source_kind='referral' and r.invitee_id=invitee);
  assert (select sum(balance) from vvr.wallets w join vvr.players p on p.id=w.player_id
    where p.telegram_id in ('79201','79202') and w.resource='gold')=18;
end;
$$;
SQL
pg -c "select vvr.resolve_player((73000+i)::text,'Arena simultaneous client') from generate_series(0,39) i" >/dev/null
docker exec -i "$container" sh -c 'cat > /tmp/arena-join.sql' <<'SQL'
select public.vvr_arena_join(id,'chaos') from vvr.players where telegram_id=(73000+:client_id)::text;
SQL
docker exec "$container" pgbench -n -c 40 -j 4 -t 1 -U postgres -f /tmp/arena-join.sql postgres > "$results/arena"
grep -Fq 'number of transactions actually processed: 40/40' "$results/arena"
pg <<'SQL'
do $$
begin
 assert (select count(*) from vvr.arena_rooms)=1;
 assert (select count(*) from vvr.arena_room_seats)=40;
 assert (select ready_at is not null from vvr.arena_rooms);
end;
$$;
SQL
docker exec -i "$container" sh -c 'cat > /tmp/arena-checkpoint.sql' <<'SQL'
select public.vvr_arena_checkpoint(id,0,jsonb_build_object('id',id,'client',:client_id),false) from vvr.arena_rooms;
SQL
docker exec "$container" pgbench -n -c 40 -j 4 -t 1 -U postgres -f /tmp/arena-checkpoint.sql postgres > "$results/arena"
grep -Fq 'number of transactions actually processed: 40/40' "$results/arena"
pg <<'SQL'
do $$
begin
 assert (select revision=1 and (snapshot->>'client')::int between 0 and 39 from vvr.arena_rooms);
end;
$$;
SQL
node --import tsx scripts/qa/team-arena-rpc.ts "$container"
listing=$(pg -At <<'SQL'
select vvr.resolve_player('71001','Seller') as seller,
       vvr.resolve_player('71002','Buyer A') as buyer_a,
       vvr.resolve_player('71003','Buyer B') as buyer_b \gset
select vvr.issue_resource(:'buyer_a','fixtures','71000000-0000-0000-0000-000000000001','gold',100) as funded_a,
       vvr.issue_resource(:'buyer_b','fixtures','71000000-0000-0000-0000-000000000001','gold',100) as funded_b,
       vvr.issue_item(:'seller','fixtures','71000000-0000-0000-0000-000000000002','shield') as item \gset
select public.vvr_community(:'seller','trade',jsonb_build_object('kind','list',
  'operationId',gen_random_uuid(),'itemId',:'item','price',60))->>'listingId';
SQL
)
buy() {
  pg -At -v listing="$listing" -v telegram="$1" <<'SQL'
select id from vvr.players where telegram_id=:'telegram' \gset
set role service_role;
select public.vvr_community(:'id','trade',jsonb_build_object('kind','buy',
 'operationId',gen_random_uuid(),'listingId',:'listing'));
SQL
}
buy 71002 > "$results/a" 2>&1 & first=$!
buy 71003 > "$results/b" 2>&1 & second=$!
first_status=0; wait "$first" || first_status=$?
second_status=0; wait "$second" || second_status=$?
[[ "$first_status" == 0 && "$second_status" != 0 || "$first_status" != 0 && "$second_status" == 0 ]]
grep -q 'listing_unavailable' "$results"/{a,b}
pg <<'SQL'
do $$
begin
 assert (select balance from vvr.wallets w join vvr.players p on p.id=w.player_id where p.telegram_id='71001')=54;
 assert (select array_agg(balance order by balance) from vvr.wallets w join vvr.players p on p.id=w.player_id
   where p.telegram_id in ('71002','71003'))=array[40::bigint,100::bigint];
 assert (select count(*) from vvr.auction_listings where status='sold')=1;
end;
$$;
SQL
pg <<'SQL'
select vvr.resolve_player('78101','Enhancement concurrency') as actor \gset
select vvr.issue_resource(:'actor','fixtures',gen_random_uuid(),'gold',1000);
select vvr.issue_item(:'actor','fixtures',gen_random_uuid(),'world-boss-trophy');
SQL
upgrade() {
 pg -At <<'SQL'
select p.id as actor,i.id as item from vvr.players p
 join vvr.network_items i on i.owner_id=p.id where p.telegram_id='78101' \gset
set role service_role;
select public.vvr_enhance_item(:'actor',:'item',0,'78101000-0000-0000-0000-000000000001');
SQL
}
upgrade > "$results/upgrade-a" & first=$!
upgrade > "$results/upgrade-b" & second=$!
wait "$first"
wait "$second"
cmp "$results/upgrade-a" "$results/upgrade-b"
pg <<'SQL'
do $$
begin
 assert (select i.enhancement_rank from vvr.network_items i join vvr.players p on i.owner_id=p.id
  where p.telegram_id='78101')=1;
 assert (select w.balance from vvr.wallets w join vvr.players p on w.player_id=p.id
  where p.telegram_id='78101' and w.resource='gold')=900;
end;
$$;
SQL
pg < tests/pg/w066-brotherhood-activity.sql
finish_oath_room() {
  pg -At -v room="$1" <<'SQL'
select player_id from vvr.arena_room_seats where room_id=:'room' \gset
set role service_role;
select public.vvr_arena_checkpoint(:'room',0,jsonb_build_object('id',:'room',
 'result',jsonb_build_object('reason','hp','winner',0,'finishedAt',floor(extract(epoch from clock_timestamp())*1000)),
 'players',jsonb_build_array(jsonb_build_object('id',:'player_id','fought',true,'side',0),
  jsonb_build_object('id','bot-1','bot',true,'fought',true,'side',1))),true);
SQL
}
finish_oath_room 79700000-0000-4000-8000-000000000001 > "$results/oath-a" & first=$!
finish_oath_room 79700000-0000-4000-8000-000000000002 > "$results/oath-b" & second=$!
wait "$first"
wait "$second"
test "$(cat "$results/oath-a")" = 1
test "$(cat "$results/oath-b")" = 1
pg <<'SQL'
do $$
declare
  inviter uuid:=(select id from vvr.players where telegram_id='79701');
  invitee uuid:=(select id from vvr.players where telegram_id='79702');
  record_id uuid;
begin
  assert public.vvr_referrals(invitee,null)#>>'{brotherhood,incoming,days}'='1';
  assert public.vvr_referrals(inviter,null)#>>'{brotherhood,active}'='1';
  assert (select count(*) from vvr.brotherhood_awards where invitee_id=invitee and kind='oath')=2;
  assert not exists(select from vvr.score_events where player_id in (inviter,invitee));
  for record_id in select id from vvr.brotherhood_awards where invitee_id=invitee and kind='oath' loop
    assert (select public.vvr_brotherhood_claim(recipient_id,record_id)->>'status' from vvr.brotherhood_awards where id=record_id)='received';
    assert (select public.vvr_brotherhood_claim(recipient_id,record_id)->>'status' from vvr.brotherhood_awards where id=record_id)='received';
  end loop;
  assert (select count(*) from vvr.resource_receipts where player_id in (inviter,invitee) and source_kind='brotherhood' and amount=10)=2;
end;
$$;
SQL
echo 'W066 Postgres: identity, grants, escrow race, moderation and ranking verified'

# The scratch database tests concurrent holds, without providing any payout adapter.
pg <<'SQL'
select vvr.resolve_player('54092','Release test player') as player \gset
select public.vvr_ton_wallet(:'player','link','0:'||repeat('a',64),true);
update vvr.red_controls set enabled=true,withdrawals_enabled=true where id;
insert into vvr.red_wallets(player_id,available) values(:'player',50000);
SQL
hold_red() {
  pg -Atq -v operation="$1" <<'SQL'
select id as player from vvr.players where telegram_id='54092' \gset
set role service_role;
select public.vvr_red_action(:'player',jsonb_build_object('kind','request','operation',:'operation',
 'units','50000'))->>'status';
SQL
}
hold_red 54092000-0000-4000-8000-000000000001 > "$results/red-a" & first=$!
hold_red 54092000-0000-4000-8000-000000000002 > "$results/red-b" & second=$!
wait "$first"
wait "$second"
test "$(sort "$results/red-a" "$results/red-b")" = $'ok\nrequest_pending'
echo 'W066 red ledger: one concurrent withdrawal hold'

# Direct gateway (Мастер-ТЗ №14): tokens made by the Edge Function's own issueVvrSession are checked by the database.
direct_key=$(od -An -N48 -tx1 /dev/urandom | tr -d ' \n')
pg -c "create schema if not exists vault; create table if not exists vault.decrypted_secrets(name text,decrypted_secret text);
 delete from vault.decrypted_secrets where name='VVR_SESSION_SECRET'; insert into vault.decrypted_secrets values('VVR_SESSION_SECRET','$direct_key');"
direct_player=$(pg -At -c "select vvr.resolve_player('77001','Direct test')")
read -r direct_valid direct_expired direct_foreign < <(node --import tsx scripts/qa/direct-token.ts "$direct_key" "$direct_player")
pg -At -c "select set_config('t.player','$direct_player',false),set_config('t.valid','$direct_valid',false),
 set_config('t.expired','$direct_expired',false),set_config('t.foreign','$direct_foreign',false)" \
 -v player="$direct_player" -v valid="$direct_valid" -v expired="$direct_expired" -v foreign="$direct_foreign" \
 -f /dev/stdin < tests/pg/w066-direct-gateway.sql | grep -q 'ok direct gateway'
pg -At -c "select set_config('t.player','$direct_player',false),set_config('t.valid','$direct_valid',false)" \
 -f /dev/stdin < tests/pg/w066-ad-revenue.sql | grep -q 'ok ad revenue'
pg -c "drop table vault.decrypted_secrets;"
echo 'W066 direct gateway: session tokens, rights, track, boss, rollup'
echo 'W066 ad revenue: report, device outcomes, gateway branch'
