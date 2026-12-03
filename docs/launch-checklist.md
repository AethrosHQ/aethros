# Launch checklist (Elysium mainnet, Genesis wave)

Work through this list in order. Every step that spends HYPE (deploy gas, the Reserve seed) runs
only after the owner has confirmed the amount.

## Before deploy

- [ ] All suites are green on the commit being deployed:
  - `cd contracts && ELYSIUM_RPC=https://rpc.elysium.kinetiq.xyz forge test` (unit, fuzz, invariant and the read-only fork E2E)
  - `cd keeper && npm test && npx tsc --noEmit`
  - `cd web && npx vitest run && npx tsc --noEmit && npm run build`
- [ ] A full round on a local anvil fork passed: deploy, `acceptOwnership`, seed, summon, keeper reveal, harvest, ascend. The keeper burst test (`npm run burst` in `keeper/`) revealed every commit before `target + 256`.
- [ ] Addresses are decided and double-checked (checksummed, on the right chain):
  - `OWNER` (a multisig is recommended; it must be able to send `acceptOwnership()`),
  - `TREASURY` (immutable after deploy; receives the 5% share and royalties),
  - the deployer key (fresh, only funded with deploy gas),
  - the keeper key (fresh, separate from the deployer).
- [ ] `contracts/.env` (never committed) has `NETWORK=elysium` and `CONFIRM_NETWORK=elysium`.
- [ ] The deploy dry run against the live RPC (`forge script script/Deploy.s.sol --rpc-url $ELYSIUM_RPC`, no `--broadcast`) succeeds and logs the expected owner and pendingOwner. Show the gas estimate to the owner and wait for "go".
- [ ] The RPC is the real Elysium endpoint: `cast chain-id` returns `99901` and `cast rpc anvil_nodeInfo` fails. The deploy script refuses an RPC that answers `anvil_nodeInfo`, but check it by hand as well.
- [ ] The explorer verifier flags are confirmed (see `docs/chain.md`: Blockscout-style API at `https://elysium.kinetiq.xyz/api`). Try `forge verify-contract` on a throwaway contract or verify right after deploy, and record the working flags in `docs/chain.md`.

## Deploy

- [ ] Broadcast `script/Deploy.s.sol` with the verifier flags. `deployments/elysium.json` is written with `chainId`, the addresses and `deployBlock`.
- [ ] Check the script output: on the NFT, the Pool and the Urn, `owner` is the deployer and `pendingOwner` is `OWNER` (or there is no pending owner when `OWNER` is the deployer).
- [ ] `OWNER` calls `acceptOwnership()` on the NFT, the Pool and the Urn. Confirm `owner()` on all three and that `pendingOwner()` is zero.
- [ ] `price()` is `250000000000000000` (0.25 HYPE), `waveCap()` is `333` and `maxPerTx()` is `5`.
- [ ] `treasury()` on the Urn is the intended Treasury address.
- [ ] All contracts are verified on the explorer.
- [ ] Optional: after a separate confirmation of the amount (about 19 HYPE covers roughly 10 concurrent batches that can still hit Mythic at the 0.25 HYPE price; the sale also works unseeded), the urn owner runs `script/SeedReserve.s.sol` with `SEED_WEI` and `CONFIRM_SEED_WEI` set to the same value. Check `reserve()` and `currentMaxTier(1)`.
- [ ] Set the NFT base URI to the production metadata URL.

## Keeper

- [ ] The keeper host has `RPC_URL`, `NETWORK=elysium` and `KEEPER_PK` set, and a copy of `deployments/elysium.json`.
- [ ] The keeper account is funded well above 0.05 HYPE (it logs a warning below that) and is watched.
- [ ] The keeper starts, logs the right urn and pool addresses, and reveals a first test summon.

## Fee share (after the token launches on Montra)

- [ ] Create a dedicated fee wallet. It must differ from the keeper's gas wallet and from the owner's main wallet. Set it as the creator fee recipient on Montra.
- [ ] Set `FEE_WALLET_PK` (the fee wallet key) and `FEE_OWNER_ADDRESS` (where the owner's half goes) on the keeper host. The defaults are 50/50, a daily split, a 0.1 HYPE minimum and a 0.02 HYPE gas buffer; see `keeper/README.md`.
- [ ] Optional daily claim: set `MONTRA_TOKEN` (the AETHROS token) so the keeper claims the Montra creator fees into the fee wallet before each split. Empty the fee wallet first, because its HYPE beyond the gas buffer is split. Check the startup log shows the hook and poolId and no "not the recipient" warning.
- [ ] Restart the keeper and check the `fee share on` line shows the right wallet, owner address and pool share.
- [ ] After the first split, check the pool's `undistributed` rose and the owner address received its half.
- [ ] If Montra pays fees in the token itself, swap them to HYPE in the fee wallet first. The keeper only forwards native HYPE.

## Web

- [ ] `cd web && npm run sync` after deploy, so `lib/abi.ts` and `lib/deployments/elysium.json` (with `deployBlock`) are current. Commit the output.
- [ ] `deployBlock` is present in `web/lib/deployments/elysium.json`, or `NEXT_PUBLIC_START_BLOCK` is set to the deploy block.
- [ ] The hosted build uses `NEXT_PUBLIC_NETWORK=elysium` (a build with `anvil` fails on Vercel/CI by design) and `NEXT_PUBLIC_SITE_URL` is set.
- [ ] `/api/stats` and `/api/owned/<address>` answer on the deployed site.
- [ ] `/api/points` answers on the deployed site, and `/points` shows the first holders once the first summon is revealed.
- [ ] When the token date is known, set `NEXT_PUBLIC_POINTS_SNAPSHOT` (ISO-8601, e.g. `2027-01-15T00:00:00Z`) on the hosted build and redeploy. Season 1 accrual stops at that time. Announce it on X first.

## Disclosure

- [ ] The randomness disclosure (README, "Randomness and known limitations"; DESIGN.md §10a) is published on the site before the first summon: the sequencer can see outcomes, a sophisticated actor could try to grind on a quiet chain, and the Genesis cap of 333 limits exposure.
- [ ] The age and region gate and the "unaudited" notice are live.

## Operating notes

- [ ] After any pause the owner cannot pause again for 8 days (7 days maximum pause plus 1 unpaused day), so only pause for real emergencies.
- [ ] Waves open in steps of at least 333, or straight to 3,333. `setWaveCap` with a smaller step reverts with `WaveStepTooSmall`.

## After Genesis

- [ ] An independent review or audit happens before `waveCap` is raised past 333.
