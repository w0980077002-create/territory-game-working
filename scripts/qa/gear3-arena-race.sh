#!/usr/bin/env bash
# Run from the repository root. No ports, host databases or application credentials.
set -euo pipefail
box="vvr-gear-check-$$"
docker run --network none --name "$box" -d -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17 >/dev/null
trap 'docker rm -f "$box" >/dev/null' EXIT
for attempt in {1..45}; do
 if docker exec "$box" pg_isready -q -h 127.0.0.1 -U postgres; then break; fi
 sleep 1
done
db(){ docker exec -i "$box" psql -XAtq -v ON_ERROR_STOP=1 -U postgres "$@"; }
fixture=scripts/qa/gear3-arena-pg.sql
migration=supabase/migrations/20261227010000_vvr_arena_gear.sql
sed -e "/^\\\\ir /r $migration" -e '/^\\ir /d' "$fixture" | db
sed -e '/^begin;/d' -e '/^\\ir /,$d' "$fixture" | db
db <<'SQL'
alter table vvr.solo_snapshots add column request_id uuid, add column checksum text,
 add column created_at timestamptz default now();
grant usage on schema vvr to service_role;
SQL
db <supabase/migrations/20261124160253_vvr_snapshot_api.sql
db <"$migration"
player=00000000-0000-4000-8000-000000000001
stage(){
 db -c "set role service_role; select public.vvr_stage_arena_gear('$player',
  '{\"version\":1,\"level\":$1,\"saga\":{\"box\":{\"hunt\":{\"made\":[\"sun-boots\"]}}}}');"
}
recovery(){
 db -c "set role service_role; select public.vvr_snapshot_read('$player',false);"
}
before=$(recovery)
for first in 36 80; do
 second=$((116-first))
 a=$(stage "$first")
 b=$(stage "$second")
 test "$(db -c "select public.vvr_arena_gear('fixture','1001','$a')->>'level'")" = "$first"
 test "$(db -c "select public.vvr_arena_gear('fixture','1001','$b')->>'level'")" = "$second"
 test "$(recovery)" = "$before"
done
# A genuine new save lands after the devices' initial reads, before both retry.
test "$(db -c "select public.vvr_snapshot_store('$player',2,gen_random_uuid(),'{\"version\":1,\"level\":99}');")" = 3
latest=$(recovery)
stage 37 >/dev/null & a=$!
stage 81 >/dev/null & b=$!
wait "$a"; wait "$b"
test "$(recovery)" = "$latest"
test "$(db -c "select (public.vvr_snapshot_read('$player',false)->>'raw')::jsonb->>'level'")" = 99
test "$(db -c "select count(*) from vvr.arena_gear_checks")" = 4
echo 'PASS PG17: owner, expiry, both device orders, parallel submissions, third-session recovery'
# CAS rejects stale revisions but cannot reject damage after the old reader refreshes.
# Keep this reproducer until there is a separately approved authoritative ledger.
db <<'SQL'
do $$
declare
 player uuid := '00000000-0000-4000-8000-000000000001';
 good text := '{"version":1,"inventory":[{"id":"sun-boots","upgrade":7}],"saga":{"box":{"hunt":{"made":["sun-boots"]}}}}';
 bad text := '{"version":1,"inventory":[],"saga":{"box":{"hunt":{"made":["sun-boots"]}}}}';
 winner text;loser text;r integer:=3;request uuid;
begin
 foreach winner in array array[good,bad] loop
  loser:=case when winner=good then bad else good end;
  request:=gen_random_uuid();
  perform public.vvr_snapshot_store(player,r,request,winner);
  begin
   perform public.vvr_snapshot_store(player,r,gen_random_uuid(),loser);
   raise exception 'stale revision accepted';
  exception when unique_violation then
   if sqlerrm<>'snapshot_revision_conflict' then raise; end if;
  end;
  r:=r+1;
  if (public.vvr_snapshot_read(player,false)->>'raw') is distinct from winner then raise exception 'wrong third read'; end if;
  if public.vvr_snapshot_store(player,r-1,request,winner)<>r then raise exception 'retry changed revision'; end if;
 end loop;
 if (public.vvr_snapshot_read(player,true)->>'raw') is distinct from good then raise exception 'protected backup unavailable'; end if;
end $$;
SQL
echo 'Pre-migration baseline reproduced: latest-revision legacy damage is accepted, previous copy still contains upgrade 7'
