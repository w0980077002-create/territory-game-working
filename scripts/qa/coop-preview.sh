#!/usr/bin/env bash
set -euo pipefail
container="vvr-w066-qa-$$"
results=$(mktemp -d)
cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
  rm -rf "$results"
}
trap cleanup EXIT
docker run --rm -d --name "$container" --network none -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17 >/dev/null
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
# Reuse the real duplicate-hit fixture, including the unrelated outsider.
python3 - <<'PY' | pg -At > "$results/view.json"
from pathlib import Path
sql = Path('tests/pg/w066-guild-boss-quests.sql').read_text()
point = '  assert (public.vvr_guild_community(leader,'
assert sql.count(point) == 1
print(sql.replace(point, """
  perform set_config('qa.view',jsonb_build_object(
    'quest', public.vvr_guild_community(leader,'guild','{}')->'quests'->0,
    'boss', public.vvr_world_boss_state('72921')->'event'
  )::text,true);
""" + point).replace('rollback;', "select current_setting('qa.view'); rollback;"))
PY
node scripts/qa/coop-preview.cjs "$results/view.json"
