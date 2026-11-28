#!/usr/bin/env bash
# Probes the live Railway Arena without credentials: the server answers, lets only the game page
# call it, and refuses unsigned Telegram data and requests without a session.
set -uo pipefail
base="${ARENA_ORIGIN:-https://vvr-arena-test-staging.up.railway.app}"
page="${PAGES_ORIGIN:-https://w0980077002-create.github.io}"
failed=0
check(){ # name expected-status expected-text curl-args...
  local name="$1" want="$2" text="$3" out status;shift 3
  out=$(curl -s -m 20 -D - -w '\n%{http_code}' "$@")
  status=${out##*$'\n'};out=${out%$'\n'*}
  if [[ "$status" == "$want" && "$out" == *"$text"* ]];then echo "| $name | ok | $status |"
  else echo "| $name | FAILED | $status $(tail -c 200 <<<"$out" | tr '\r\n' '  ') (expected $want $text) |";failed=1;fi
}
{
echo "| Arena check | Result | Answer |"
echo "|---|---|---|"
check "arena: server answers" 200 '"ok":true' "$base/arena-api/health"
check "arena: game page may call it" 204 "$page" -X OPTIONS "$base/arena-api/auth" -H "Origin: $page" \
  -H 'Access-Control-Request-Method: POST'
foreign=$(curl -s -m 20 -D - -o /dev/null -X OPTIONS "$base/arena-api/auth" -H 'Origin: https://example.com' \
  -H 'Access-Control-Request-Method: POST')
if [[ -n "$foreign" && "${foreign,,}" != *access-control-allow-origin* ]];then echo "| arena: other sites get no CORS | ok | - |"
else echo "| arena: other sites get no CORS | FAILED | $(head -c 200 <<<"$foreign" | tr '\r\n' '  ') |";failed=1;fi
check "arena: unsigned Telegram data refused" 401 '' -X POST "$base/arena-api/auth" -H 'content-type: application/json' \
  -d '{"initData":"user=%7B%22id%22%3A1%7D&auth_date=1&hash=00"}'
check "arena: no session, no stock" 401 '' "$base/arena-api/live/consumables" -H 'x-arena-tab: 00000000-0000-4000-8000-000000000000'
} | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
exit $failed
