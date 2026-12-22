#!/usr/bin/env bash
# First victory → Founder title at once, then the Battle of factions, end to end:
# scratch PostgreSQL with every migration + the real vvr-community and vvr-campaign under Deno + the game in a mobile browser.
set -euo pipefail
bin=$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1); deno=${DENO:-npx -y deno@2.5.6}
dir=$(mktemp -d /tmp/vvr-ff-e2e-XXXX); export PGHOST=$dir PGPORT=55437
as() { if [ "$(id -u)" = 0 ]; then su postgres -c "$*"; else bash -c "$*"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$dir"; chmod 755 "$dir"
as "$bin/initdb -D $dir/data -A trust -U postgres >/dev/null"
as "$bin/pg_ctl -D $dir/data -o '-p $PGPORT -k $dir -c listen_addresses=' -l $dir/log -w start >/dev/null"
pids=()
cleanup() { for p in "${pids[@]:-}"; do kill -- "-$p" 2>/dev/null || true; done; as "$bin/pg_ctl -D $dir/data -m fast stop >/dev/null" || true; }
trap cleanup EXIT
pg() { psql -Xq -v ON_ERROR_STOP=1 -U postgres "$@"; }
pg -c 'create role anon; create role authenticated; create role service_role;'
for file in supabase/migrations/*.sql; do PGOPTIONS='-c client_min_messages=warning' pg -1 -f "$file" >/dev/null; done
pg -c "update vvr.network_features set enabled=true where name='founders_1000'"
[ -f .tmp/qa/fixtures.json ] || node --import tsx scripts/qa/fixtures.ts
npm run -s campaign:edge:build 2>/dev/null
export SUPABASE_URL=http://127.0.0.1:18792 SUPABASE_SERVICE_ROLE_KEY=local-service-role
export VVR_SESSION_SECRET=local-session-secret-for-browser-checks TELEGRAM_BOT_TOKEN=1:local-bot-token-for-browser-checks VVR_WEB_ORIGIN=http://127.0.0.1:18791
PORT=18792 COMMUNITY_PORT=18795 CAMPAIGN_PORT=18796 setsid node scripts/qa/edge-local.mjs >"$dir/gateway.txt" 2>&1 & pids+=($!)
DENO_SERVE_ADDRESS=tcp:127.0.0.1:18795 setsid $deno run -A --no-check --no-config supabase/functions/vvr-community/index.ts >"$dir/community.txt" 2>&1 & pids+=($!)
DENO_SERVE_ADDRESS=tcp:127.0.0.1:18796 setsid $deno run -A --no-check --no-config .tmp/campaign-edge/index.js >"$dir/campaign.txt" 2>&1 & pids+=($!)
VITE_VVR_COMMUNITY_URL=$SUPABASE_URL/functions/v1/vvr-community setsid node_modules/.bin/vite --host 127.0.0.1 --port 18791 --strictPort >"$dir/vite.txt" 2>&1 & pids+=($!)
for port in 18795 18796 18791; do for i in $(seq 60); do curl -s -o /dev/null "http://127.0.0.1:$port/" && break; sleep 1; done; done
node scripts/qa/founder-faction-e2e.cjs || { tail -n 15 "$dir"/{gateway,community,campaign}.txt; exit 1; }
