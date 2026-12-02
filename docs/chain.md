# Elysium chain facts

Recorded on 2026-12-03 from read-only calls against the public mainnet RPC. Nothing was sent to the network.

| Item | Value | Source |
|---|---|---|
| Network | Elysium mainnet (Arbitrum Orbit L2, settles to HyperEVM chain 999, gas token HYPE) | Elysium docs, "Connecting to Elysium" |
| Chain ID | `99901` | `cast chain-id`; matches the docs |
| Testnet chain ID | `99801` (not used) | Elysium docs |
| RPC | `https://rpc.elysium.kinetiq.xyz` | Elysium docs; responds |
| Explorer | `https://elysium.kinetiq.xyz/explorer` | Elysium docs, "Connecting to Elysium" |
| Explorer API | `https://elysium.kinetiq.xyz/api` (also under `/explorer/api`) | probed: answers `?module=stats&action=ethsupply` and `?module=contract&action=getabi` |
| Verifier type | Blockscout-style (unverified) | The explorer UI has "Verified contracts" and "Verify contract" pages and serves an Etherscan-compatible `module=...&action=...` API; the `/api/v2` paths sit behind a bot-check page, so the Blockscout backend could not be confirmed directly. The exact `forge verify-contract` flags still need to be tested at deploy time. |
| `ArbSys` at `0x0000000000000000000000000000000000000064` | responds | `cast call` |
| `arbBlockNumber()` | `15651112` at the time of the call (non-zero, increasing) | `cast call` |
| `arbBlockHash(n)` | returns a hash for recent blocks (n within the last 256); reverts with `InvalidBlockNumber(requested, current)` otherwise | `cast call` |
| `arbOSVersion()` | raw `116`, so ArbOS version 61 (the precompile returns 55 + version) | `cast call` |
| ERC-6551 registry `0x000000006551c19487814612e58FE06813775758` | code present (571 bytes), no deploy needed | `cast code` |

## Consequences for the build

- `ArbSys.arbBlockNumber()` and `arbBlockHash()` work, so the commit-reveal design in the spec holds. The server-signed-seed fallback is not needed.
- ArbOS 61 is at least 30, so the Cancun EVM version is used (`evm_version = "cancun"`).
- The canonical ERC-6551 registry already exists; do not deploy another one.
- Define the chain manually in viem (`defineChain`); do not use a built-in chain definition.

## Commands used

```sh
cast chain-id --rpc-url https://rpc.elysium.kinetiq.xyz
cast call 0x0000000000000000000000000000000000000064 "arbBlockNumber()(uint256)" --rpc-url https://rpc.elysium.kinetiq.xyz
cast call 0x0000000000000000000000000000000000000064 "arbOSVersion()(uint256)" --rpc-url https://rpc.elysium.kinetiq.xyz
cast call 0x0000000000000000000000000000000000000064 "arbBlockHash(uint256)(bytes32)" <recent block> --rpc-url https://rpc.elysium.kinetiq.xyz
cast code 0x000000006551c19487814612e58FE06813775758 --rpc-url https://rpc.elysium.kinetiq.xyz
```
