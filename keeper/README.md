# Aethros keeper

Reveals summoning commits once their target L2 block has passed, nudges the chain with a
0-value self-transaction when blocks stall, and calls the pool's daily `harvest()`. It cannot
influence outcomes: seeds come from the target block hash.

## How it works

- **Finding commits.** Every tick the keeper reads `commitCount()` and walks the new ids with a
  multicall of `commits(id)`, keeping the unrevealed ones. This needs no event logs, so a missed
  or pruned log can never hide a commit. `Committed` / `Revealed` logs are still scanned from
  `START_BLOCK` or, by default, the head at startup (the id walk already covers history), a few
  chunks per tick and only after reveals, as a fast path.
- **Revealing.** All commits past their target are ordered by blocks left before the hash window
  closes (`target + 256 - current`), with already expired ones last. Gas is estimated for all of
  them (which also drops commits someone else revealed), then the transactions are sent back to
  back with locally assigned sequential nonces, and the receipts are awaited together. A failed
  send stops the batch so no nonce gap is left; the rest goes out on the next tick.
- **Polling.** Ticks run every second; viem polls blocks and receipts every 500 ms.
- **Harvest** is checked every 30 s, and the receipt status is verified.
- **Balance.** A warning is logged when the keeper holds less than 0.05 HYPE.

## Configuration

Copy `.env.example` to `.env` (never commit it) or export the variables:

| Variable | Meaning |
| --- | --- |
| `RPC_URL` | JSON-RPC endpoint |
| `KEEPER_PK` | funded key of the keeper account |
| `NETWORK` | `anvil` or `elysium`; reads `deployments/<NETWORK>.json`, whose `chainId` must match the RPC |
| `START_BLOCK` | optional first block of the log fast path (default: the head at startup) |
| `LOG_CHUNK` | optional getLogs block span, integer of at least 100 (default 5000; halved automatically on range-limit errors, floor 100) |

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
# If OWNER differs from the deployer, OWNER must call acceptOwnership() on the NFT, pool and urn.
NETWORK=anvil DEPLOYER_PK=<urn owner key> SEED_WEI=5000000000000000000 \
  forge script script/SeedReserve.s.sol --rpc-url http://127.0.0.1:8545 --broadcast

cd ../keeper
RPC_URL=http://127.0.0.1:8545 NETWORK=anvil KEEPER_PK=<anvil key> npm start
```

Anvil only mines on transactions, so the keeper's poke path is what advances the chain.
On the Elysium fork, anvil accounts #1 to #7 and #9 carry code from the live chain; use #0 or
fresh keys funded with `anvil_setBalance`.

### Burst test

`npm run burst` (with `RPC_URL` and `NETWORK=anvil`) funds fresh accounts on the fork, sends
about 70 commits within about 30 seconds and reports how quickly the running keeper revealed
them and the smallest margin left before `target + 256`. It refuses to run against anything that
does not answer `anvil_nodeInfo`. Tune it with `BURST_COMMITS`, `BURST_SECONDS` and `BURST_ACCOUNTS`.

Never point the keeper at a live network from a dev setup, and never use anvil keys anywhere else.
