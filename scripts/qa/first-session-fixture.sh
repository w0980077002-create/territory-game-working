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
from unnest(array['qa','guest','ram','portal','unsigned','unknown']) with ordinality u(x,n);
SQL
cat scripts/qa/first-session.sql
echo "\set as_of '2026-12-09T00:00Z'"
cat scripts/qa/first-session.sql
echo 'rollback;'
} | docker exec -i "$box" psql -XAtq -U postgres -v ON_ERROR_STOP=1 -v fixture_only=1 -v tags='{minotaur27_meta}' -v since='2026-12-01 00:00Z' -v as_of='2026-12-03 12:00Z')
echo "SYNTHETIC $result"
test "$result" = 'minotaur27_meta|3|2|1|1|1|1|1|1|2|1|2|0|0
minotaur27_meta|3|3|1|1|1|1|2|1|3|1|3|1|2'
