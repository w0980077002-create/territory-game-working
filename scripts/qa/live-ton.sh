#!/usr/bin/env bash
# Checks that toncenter v3 still answers in the shape the USDT payout verifier (_shared/ton.ts) reads.
# No credentials, read-only. DISCOVER=1 prints a raw sample for schema review.
set -uo pipefail
api="${TONCENTER:-https://toncenter.com/api/v3}"
usdt="${USDT_MASTER:-EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs}"
failed=0
get(){ sleep 1.2; curl -s -m 20 "$api/$1"; }
masters=$(get "jetton/masters?address=$usdt&limit=1")
transfers=$(get "jetton/transfers?jetton_master=$usdt&direction=out&limit=1&sort=desc")
if [[ "${DISCOVER:-}" == 1 ]];then
 echo "== masters";echo "$masters" | head -c 3000;echo
 echo "== transfers";echo "$transfers" | head -c 4000;echo
 echo "== commented transfer";get "jetton/transfers?jetton_master=$usdt&limit=100&sort=desc" | jq -c '[.jetton_transfers[]|select(.decoded_forward_payload!=null)][0]|{forward_payload,decoded_forward_payload,query_id,trace_id}'
fi
check(){ # name jq-expression input
 if jq -e "$2" >/dev/null 2>&1 <<<"$3";then echo "| $1 | ok |";else echo "| $1 | FAILED |";failed=1;fi
}
{
echo "| TON check | Result |"
echo "|---|---|"
check "toncenter: USDT master has 6 decimals" '.jetton_masters[0].jetton_content.decimals=="6"' "$masters"
check "toncenter: transfer fields present" '.jetton_transfers[0]|has("source") and has("destination") and has("amount") and has("transaction_hash") and has("transaction_now") and has("transaction_aborted") and has("jetton_master") and has("trace_id")' "$transfers"
hash=$(jq -r '.jetton_transfers[0].transaction_hash // empty' <<<"$transfers")
if [[ -n "$hash" ]];then
 tx=$(get "transactions?hash=$(jq -rn --arg h "$hash" '$h|@uri')&limit=1")
 [[ "${DISCOVER:-}" == 1 ]] && { echo "== transaction";echo "$tx" | head -c 2500;echo; }
 check "toncenter: transaction lookup by hash" '.transactions[0]|has("hash") and has("now") and has("total_fees")' "$tx"
fi
} | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
exit $failed
