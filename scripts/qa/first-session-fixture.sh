#!/usr/bin/env bash
set -euo pipefail
box="first-session-$$"
docker run --network none --name "$box" -d -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17 >/dev/null
trap 'docker rm -f "$box" >/dev/null' EXIT
until docker exec "$box" pg_isready -h 127.0.0.1 -U postgres -q; do sleep 1; done
result=$({
cat <<'SQL'
begin;
set local timezone='Asia/Tokyo';
create temporary view fixture_events as
select who player_id,s session_id,scope,created created_at,created+delta::interval as at,kind,d::jsonb as data
from (values
 (1,'a','verified','2026-12-01 08:00Z'::timestamptz,'0','enter','{"first":true,"source":"minotaur27_meta"}'),
 (1,'a','verified','2026-12-01 08:00Z','1 min','battle','{"mode":"campaign","win":false}'),
 (1,'a','verified','2026-12-01 08:00Z','3 min','battles','{"mode":"campaign","wins":1,"count":1}'),
 (1,'a','verified','2026-12-01 08:00Z','4 min','stage','{"stage":2}'),
 (1,'a','verified','2026-12-01 08:00Z','5 min','session','{"seconds":300}'),
 (1,'b','verified','2026-12-01 08:00Z','6 hours','enter','{}'),
 (1,'c','verified','2026-12-01 08:00Z','160 hours','enter','{}'),
 (1,'d','verified','2026-12-01 08:00Z','161 hours','enter','{}'),
 (2,'a','verified','2026-12-01 08:00Z','0','enter','{"first":true,"source":"minotaur27_meta"}'),
 (2,'b','verified','2026-12-01 08:00Z','24 hours','enter','{}'),
 (2,'a','verified','2026-12-01 08:00Z','170 hours','enter','{}'),
 (2,'z','verified','2026-12-01 08:00Z','184 hours','enter','{}'),
 (2,'b','verified','2026-12-01 08:00Z','1 min','battle','{"mode":"campaign","win":true}'),
 (3,'a','verified','2026-12-03 11:59Z','0','enter','{"first":true,"source":"minotaur27_meta"}'),
 (4,'a','verified','2026-12-01 08:00Z','0','enter','{"first":false,"source":"minotaur27_meta"}'),
 (5,'a','verified','2026-12-01 08:00Z','0','enter','{"first":true,"source":"minotaur27_meta2"}')
) v(who,s,scope,created,delta,kind,d)
union all
select n+10,'a',x,'2026-12-01 08:00Z','2026-12-01 08:00Z','enter','{"first":true,"source":"minotaur27_meta"}'
from unnest(array['qa','guest','ram','portal','unsigned','unknown']) with ordinality u(x,n)
union all
select 100+id,session_id,'verified',t,t+offset_at,kind,body
from (values
 (1,'reload','2026-12-01 10:00:00Z'::timestamptz,'0'::interval,'10 seconds'::interval),
 (2,'midnight','2026-12-01 23:59:55Z','0','10 seconds'),
 (3,'short','2026-12-01 23:00Z','40 minutes','29 minutes 59 seconds'),
 (4,'exact','2026-12-01 23:00Z','40 minutes','30 minutes'),
 (5,'edge','2026-12-01 23:30Z','0','30 minutes'),
 (6,'late','2026-12-01 20:00Z','3 hours 50 minutes','10 minutes'),
 (7,'day7','2026-12-01 08:00Z','159 hours 59 minutes','1 minute'),
 (8,'after','2026-12-01 23:30Z','0','30 minutes 1 second')
) cases(id,tag,t,activity,gap)
cross join lateral (values
 ('first',interval '0','enter',jsonb_build_object('first',true,'source',tag)),
 ('first',activity,'shop_open','{}'::jsonb),
 ('other',activity+gap,'enter','{}'::jsonb)
) events(session_id,offset_at,kind,body);
SQL
cat scripts/qa/first-session.sql
echo "\set as_of '2026-12-09T00:00Z'"
cat scripts/qa/first-session.sql
echo "\set tags '{after,day7,edge,exact,late,midnight,reload,short}'"
cat scripts/qa/first-session.sql
echo 'rollback;'
} | docker exec -i "$box" psql -XAtq -U postgres -v ON_ERROR_STOP=1 -v fixture_only=1 -v tags='{minotaur27_meta}' -v since='2026-12-01 00:00Z' -v as_of='2026-12-03 12:00Z')
echo "SYNTHETIC $result"
test "$result" = 'minotaur27_meta|3|2|1|1|1|1|1|1|2|1|2|0|0
minotaur27_meta|3|3|1|1|1|1|2|1|3|1|3|1|2
after|1|1|0|0|0|0|1|1|1|1|1|0|1
day7|1|1|0|0|0|0|1|0|1|0|1|0|1
edge|1|1|0|0|0|0|1|1|1|1|1|0|1
exact|1|1|0|0|0|0|1|1|1|1|1|0|1
late|1|1|0|0|0|0|1|0|1|0|1|0|1
midnight|1|1|0|0|0|0|1|0|1|0|1|0|1
reload|1|1|0|0|0|0|1|0|1|0|1|0|1
short|1|1|0|0|0|0|1|0|1|0|1|0|1'
