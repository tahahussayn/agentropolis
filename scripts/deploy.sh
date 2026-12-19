#!/usr/bin/env sh
# Deploy the city to RPC_URL (default: local anvil). Idempotent: skips if the saved deployment has code.
set -e
RPC_URL="${RPC_URL:-http://127.0.0.1:8545}"
cd "$(dirname "$0")/../contracts"
FORGE="${FORGE:-forge}"; CAST="${CAST:-cast}"
command -v "$FORGE" >/dev/null 2>&1 || FORGE="$HOME/.foundry/bin/forge"
command -v "$CAST" >/dev/null 2>&1 || CAST="$HOME/.foundry/bin/cast"
until "$CAST" chain-id --rpc-url "$RPC_URL" >/dev/null 2>&1; do echo "waiting for chain..."; sleep 1; done
CHAIN_ID=$("$CAST" chain-id --rpc-url "$RPC_URL")
DEP="../shared/deployments/$CHAIN_ID.json"
if [ -f "$DEP" ]; then
  ADDR=$(sed -n 's/.*"CityConsole": *"\(0x[0-9a-fA-F]*\)".*/\1/p' "$DEP")
  if [ -n "$ADDR" ] && [ "$("$CAST" code "$ADDR" --rpc-url "$RPC_URL")" != "0x" ]; then
    echo "city already deployed on chain $CHAIN_ID ($DEP)"; exit 0
  fi
fi
MNEMONIC="${MNEMONIC:-test test test test test test test test test test test junk}"
export DEPLOYER_KEY=$("$CAST" wallet private-key --mnemonic "$MNEMONIC" --mnemonic-index 0)
export VERIFIER=$("$CAST" wallet address --mnemonic "$MNEMONIC" --mnemonic-index 1)
export HUMAN=$("$CAST" wallet address --mnemonic "$MNEMONIC" --mnemonic-index 59)
export TREASURY=$("$CAST" wallet address --mnemonic "$MNEMONIC" --mnemonic-index 2)
"$FORGE" script script/Deploy.s.sol --rpc-url "$RPC_URL" --broadcast --slow -q
echo "deployed: $DEP"
