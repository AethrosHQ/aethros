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

## Fee share

When the AETHROS token launches on Montra, the creator trading fees are split 50/50: half goes to
the HarvestPool (shared with every living Shade by tier weight at the next `harvest()`), half to
the owner. The keeper does the forwarding; there is no new contract.

**Setup.**

1. Create a dedicated fee wallet and set it as the creator fee recipient on Montra. It must be a
   different wallet from the keeper's gas wallet (`KEEPER_PK`) and from the owner's main wallet.
   The keeper never needs the owner's main key.
2. Give the keeper the fee wallet's key as `FEE_WALLET_PK` and the owner's receiving address as
   `FEE_OWNER_ADDRESS`. Without `FEE_WALLET_PK` the feature is off.

| Variable | Meaning | Default |
| --- | --- | --- |
| `FEE_WALLET_PK` | fee wallet key; optional, unset means off | none |
| `FEE_OWNER_ADDRESS` | receives the owner's half; required when `FEE_WALLET_PK` is set | none |
| `FEE_POOL_BPS` | pool share in basis points, 0 to 10000 | `5000` |
| `FEE_MIN_SPLIT_WEI` | do nothing below this distributable amount | `100000000000000000` (0.1 HYPE) |
| `FEE_GAS_BUFFER_WEI` | always left in the fee wallet to pay gas | `20000000000000000` (0.02 HYPE) |
| `FEE_SPLIT_INTERVAL_SEC` | minimum time between splits | `86400` |

The config is validated at startup: bps in range, valid addresses, `FEE_OWNER_ADDRESS` is not the
pool, and the fee wallet is not the keeper wallet.

**What happens each day.** After reveals and harvest, once per interval the keeper reads the fee
wallet's HYPE balance and takes `distributable = balance - gas buffer`. Below the minimum it does
nothing. Otherwise it sends `distributable * FEE_POOL_BPS / 10000` to the pool as a plain value
transfer (the pool's `receive()` adds it to `undistributed`), then the remainder to
`FEE_OWNER_ADDRESS`, awaits both receipts and logs one line with both amounts and both tx hashes.
If the pool transfer fails the owner share is not sent and the split is retried next interval.
Any error here is caught on its own and never delays reveals.

**Montra claim (optional).** Montra holds the creator fees in its LaunchHook until the pool's
recipient claims them. With `MONTRA_TOKEN` set (together with `FEE_WALLET_PK`), the keeper reads
`hook()` and `poolId()` from the token at startup and logs them, then checks that a simulated
`claim(poolId, feeWallet)` from the fee wallet does not revert with the not-recipient error. If it
does, it logs a warning that the fee wallet is not the pool's recipient and turns the claim off.
Each interval, right before the split, it simulates the claim; if the amount is at least
`MONTRA_MIN_CLAIM_WEI` (default `50000000000000000`, 0.05 HYPE) it sends the claim from the fee
wallet, waits for the receipt, and logs the amount and tx hash. The claim pays native HYPE to the
fee wallet, and the split then forwards it. A failed claim is caught on its own: it never blocks
the split, reveals or harvests.

Recommended Railway variables: `MONTRA_TOKEN=0xc593daf34c42424a998245175e84aeb07f23e5a7`,
`FEE_WALLET_PK` (set by the owner), `FEE_OWNER_ADDRESS=0xB91F4D877ce80B858A67e341E3bdAf2d0CF8c7c9`
(the treasury). Everything the fee wallet holds beyond the gas buffer is split, so the owner should
empty it before enabling.

**Native HYPE only.** The keeper forwards native HYPE. If Montra pays fees in the token itself,
swap them to HYPE in the fee wallet first; token balances are ignored.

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
