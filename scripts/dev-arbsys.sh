#!/usr/bin/env bash
# Install DevArbSys at the ArbSys precompile address on a local anvil node.
# Usage: RPC_URL=http://127.0.0.1:8545 scripts/dev-arbsys.sh
set -euo pipefail

export PATH="$HOME/.foundry/bin:$PATH"
RPC_URL="${RPC_URL:-http://127.0.0.1:8545}"
ARBSYS=0x0000000000000000000000000000000000000064

if ! cast rpc --rpc-url "$RPC_URL" anvil_nodeInfo >/dev/null 2>&1; then
  echo "refusing: $RPC_URL does not answer anvil_nodeInfo (not an anvil node)" >&2
  exit 1
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT/contracts"
CODE="$(forge inspect test/mocks/DevArbSys.sol:DevArbSys deployedBytecode)"

cast rpc --rpc-url "$RPC_URL" anvil_setCode "$ARBSYS" "$CODE" >/dev/null
echo "DevArbSys installed at $ARBSYS on $RPC_URL"
if [ "$(cast code --rpc-url "$RPC_URL" "$ARBSYS")" != "$CODE" ]; then
  echo "verification failed: code at $ARBSYS does not match" >&2
  exit 1
fi
