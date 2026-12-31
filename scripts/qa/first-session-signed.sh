#!/usr/bin/env bash
# Scratch DB only. Signed session credentials are local and disposable.
set -euo pipefail
box="f15-signed-$$"
docker run --rm --network none --name "$box" -d -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17 >/dev/null
trap 'docker rm -f "$box" >/dev/null' EXIT
until docker exec "$box" pg_isready -h 127.0.0.1 -U postgres -q; do sleep 1; done
pg(){ docker exec -i "$box" psql -XAtq -U postgres -v ON_ERROR_STOP=1 "$@"; }
pg -c 'create role anon; create role authenticated; create role service_role;'
for file in supabase/migrations/*.sql;do pg -1 <"$file";done
key=$(od -An -N48 -tx1 /dev/urandom | tr -d ' \n')
pg -c "create schema if not exists vault;create table vault.decrypted_secrets(name text,decrypted_secret text);
insert into vault.decrypted_secrets values('VVR_SESSION_SECRET','$key');"
for id in 78001 78002 78003 78004;do
 owner=$(pg -c "select vvr.resolve_player('$id','Fixture')")
 read -r token expired foreign < <(node --import tsx scripts/qa/direct-token.ts "$key" "$owner")
 pg -v valid="$token" -v invalid="$foreign" <<'SQL'
select gen_random_uuid() as s,gen_random_uuid() as eid \gset
set role anon;
select jsonb_build_object('events',jsonb_build_array(
 jsonb_build_object('kind','enter','source','tgapp','id',:'eid','session',:'s','ago',0,'first',false),
 jsonb_build_object('kind','battle','mode','campaign','stage',1,'seconds',10,'win',false,'session',:'s','id',gen_random_uuid(),'ago',0)
)) as packet \gset
select public.vvr_direct(:'valid','track',:'packet')->>'stored' as first \gset
select public.vvr_direct(:'valid','track',:'packet')->>'stored' as replay \gset
select 1/( (:'first'::int=2 and :'replay'::int=0)::int ) as checked \gset
SQL
 if pg -v invalid="$foreign" >/dev/null 2>&1 <<'SQL'
select public.vvr_direct(:'invalid','track','{"events":[{"kind":"enter"}]}');
SQL
 then exit 1;fi
done
pg <<'SQL'
insert into vvr.test_players(player_id,marked_by) select id,'qa' from vvr.players where telegram_id='78002';
insert into vvr.admin_access(player_id,role) select id,'owner' from vvr.players where telegram_id='78003';
insert into vvr.world_boss_admins(telegram_id) values('78004');
SQL
PGBOX="$box" node --import tsx scripts/qa/first-session-edge.mjs
result=$({ echo 'begin read only;';cat scripts/qa/first-session.sql;echo 'rollback;'; } |
 pg -v tags='{}' -v since='2000-01-01T00:00Z' -v as_of='2100-01-01T00:00Z')
test "$result" = 'tcatalog|1|1|1|1|0|0|1|0|1|0|1|0|1
tgapp|1|1|1|0|0|0|1|0|1|0|1|0|1'
echo 'SYNTHETIC PASS signed gateway, retry, campaign loss, QA and both admin lists excluded'
