# Aethros keeper

Reveals summoning commits once their target L2 block has passed, nudges the chain with a
0-value self-transaction when blocks stall, and calls the pool's daily `harvest()`. It cannot
influence outcomes: seeds come from the target block hash.

## Configuration

Copy `.env.example` to `.env` (never commit it) or export the variables:

| Variable | Meaning |
| --- | --- |
| `RPC_URL` | JSON-RPC endpoint |
| `KEEPER_PK` | funded key of the keeper account |
| `NETWORK` | reads `deployments/<NETWORK>.json`; the RPC chain id must match its `chainId` |
| `START_BLOCK` | optional first block to scan for `Committed` logs (default: head - 100000) |
| `LOG_CHUNK` | optional getLogs block span (default 5000; halved automatically on range-limit errors, floor 100) |

```
npm install
npm test
npm start
```

## Local development on an anvil fork

Anvil forks have no ArbSys precompile, so a dev stand-in is installed at `0x64`.

```
export PATH="$HOME/.foundry/bin:$PATH"
anvil --fork-url https://rpc.elysium.kinetiq.xyz            # terminal 1
scripts/dev-arbsys.sh                                       # install DevArbSys at 0x64

cd contracts
NETWORK=anvil DEPLOYER_PK=<anvil key> OWNER=<anvil addr> TREASURY=<anvil addr> \
  forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 --broadcast
NETWORK=anvil DEPLOYER_PK=<anvil key> SEED_WEI=5000000000000000000 \
  forge script script/SeedReserve.s.sol --rpc-url http://127.0.0.1:8545 --broadcast

cd ../keeper
RPC_URL=http://127.0.0.1:8545 NETWORK=anvil KEEPER_PK=<anvil key> npm start
```

Anvil only mines on transactions, so the keeper's poke path is what advances the chain.
Never point the keeper at a live network from a dev setup, and never use anvil keys anywhere else.
