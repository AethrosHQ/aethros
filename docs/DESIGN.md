# AETHROS — Design Doc

**Date:** 2026-12-03 · **Status:** approved by the owner on 2026-12-03. Straight to mainnet, no testnet; the launch is guarded (see §12).
**Brand:** AETHROS · domain `aethros.xyz` · X `@aethroshl`
**Network:** Elysium (Kinetiq). An Arbitrum Orbit L2 on top of HyperEVM, gas paid in HYPE.

---

## 1. The idea and why

AETHROS is a collection of **Shades** NFTs on Elysium. Every Shade has its **own wallet** inside the NFT (ERC-6551), and that wallet holds **real HYPE**.

Users get a Shade through a **gacha (Summon)**. The tier is random, and the tier decides how much HYPE goes into the Shade's wallet. After that a Shade can:
- receive regular rewards (**Harvest**),
- be sold whole on a marketplace,
- be cashed out (**Ascend**): the NFT is burned and its contents are sent to the owner.

**Why:**
- On Robinhood Chain, two things are trending: gacha (PumpBox) and NFT brokers that hold assets (StonkBrokers). Neither exists on Elysium yet.
- The owner plans to launch a token on Montra later. AETHROS needs strong utility tech first, plus a "socket" for that token. The token itself is **not** designed in this document.

**Lore:** the souls of traders who "died" (liquidated, rugged) are stuck in the underworld as Shades. Through the Urn they are summoned and rise toward the **Aether**, the bright upper air of the gods above Elysium. A Shade still bites down on an **obol coin**, the fare for crossing with Charon. Ascending means the soul rises into the Aether, and the NFT owner receives whatever is in its wallet.

**Terms:**

| Term | Meaning |
|---|---|
| Shade | The NFT |
| Summon / Urn | The gacha |
| Harvest | Reward distribution |
| Ascend | Burn the NFT and cash out its contents (previously called "Release") |
| Tier | Common, Rare, Epic, Legendary, Mythic. Labels familiar to degens |

## 2. Goals, non-goals, anti-goals

**Goals**
- An MVP running on **Elysium mainnet** within one working day (about 12 hours).
  - Testing happens on a local mainnet fork, not on a testnet.
  - Mainnet opens in stages through a guarded launch (§12).
- Looks "technical": a wallet inside the NFT, an NFT card that shows the wallet contents live, and onchain statistics.
- The contracts include a slot for raising the reward weight per Shade. The token will later use this slot through the "Awaken" feature.

**Non-goals (not for this version)**
- Token design, tokenomics, launching on Montra.
- A professional audit. Deferred until the guarded phase is over (§12).
- A first-party marketplace. Trading goes through an existing NFT marketplace on Elysium, or is deferred.
- Staking to kHYPE. That is v2, once the kHYPE address on Elysium is verified.

**Anti-goals (if any of these happens, the project has failed even if the code runs)**
- An admin or owner can withdraw HYPE from a Shade's wallet or from the Reserve.
- An NFT owner can empty a Shade's wallet and then sell the empty NFT.
- A gacha outcome that is a total dud, or a "guaranteed profit" claim anywhere (UI or copy).
- A user can re-pick a gacha result after seeing it (re-roll through a refund).

## 3. Constraints

- The Elysium chain ID and RPC **must be checked with `eth_chainId`**. Research sources disagree: some say 99901 (mainnet) and 99801 (testnet), others say 999.
- Do not use viem's built-in `elysiumTestnet`. It belongs to Vulcan Forged. Use `defineChain`.
- There is no oracle or VRF on Elysium yet. Randomness must use commit-reveal.
- This is Arbitrum Orbit. Here `block.number` and `blockhash` refer to the parent chain's blocks, not L2 blocks. Use `ArbSys(0x64).arbBlockNumber()` and `arbBlockHash()`, and **verify them on the real network** first.
- One day of time. What does not fit gets cut (see §9).

## 4. Approaches considered

| | Approach | Pros | Cons |
|---|---|---|---|
| **A (chosen)** | ERC-721 + locked custom ERC-6551 wallet + onchain gacha and rewards | The NFT is truly "filled". Looks the most technical, same pattern as StonkBrokers | The most contracts (5) |
| B | Plain ERC-721, each NFT's balance tracked in a mapping inside the contract | Simplest and cheapest in gas | Not a real wallet. The "tech" value is gone |
| C | Gacha randomized on a server, result signed off-chain | Randomness is safer from the sequencer | Needs a trusted server. Less "onchain" |

The owner agreed on the "Broker NFT + Gacha" concept in the style of StonkBrokers. That is approach A.

## 5. Mechanics (specification)

### 5.1 Summon (commit-reveal)
- **Price:** 0.25 HYPE per summon (the contract default, so a fresh deploy needs no `setPrice` call), at most 10 per transaction. The price can only be changed by the owner before the first summon.
- **Supply:** at most **3,333 Shades**. Once sold out, summon closes.
- **Step 1, `commit(count, minMaxTier)`:** the user pays `count × price`. The contract stores a commit containing the user, the count, its `maxTier` (see below) and a target block (current L2 block + 2). `minMaxTier` is the lowest tier cap the user accepts, normally the one the UI showed: if other commits land first and the cap drops below it, the commit reverts with `MaxTierBelowMinimum` instead of summoning at a worse cap.
- **Step 2, `reveal(commitId)`:** callable by anyone once the target block has passed. The random seed is computed from `keccak256(arbBlockHash(target), commitId, user, i)`. That seed determines tier and traits.
- **Expiry:** if the reveal does not happen within 256 blocks, the block hash is lost. In that case every Shade from that commit **automatically becomes Common**. **There is no refund**, because a refund would let people cancel a bad result.
- **Keeper bot:** 256 L2 blocks is only about 1 minute when the chain is busy, so do not rely only on the user's browser tab to perform the reveal. The solution is a small script (Node + viem, running on a VPS or Railway) that:
  - finds unrevealed commits by walking commit ids `1..commitCount` (events are only a fast path),
  - reveals every due commit at once, most urgent first, with locally managed nonces,
  - when the chain is quiet (no new blocks), sends an empty transaction so that the target block appears.

  The keeper **cannot** influence the outcome, because the seed comes from the block hash, not from the keeper.
- **Payment split:** 85% goes to the Reserve, 10% to the Harvest Pool, 5% to the Treasury.
- **Tier limits are locked at commit time, not reveal time.** This closes a hole in the shared Reserve: if computed at reveal time, the Reserve's contents could be used up by another commit first, and people could time their reveal for advantage. How it works:
  - The Reserve is split into **Escrow** (already allocated) and **Free** (unallocated).
  - At commit, **0.5× per Shade goes straight into Escrow**. The Common allotment is therefore always safe.
  - The contract then checks the highest tier that the Free Reserve can still cover for the whole batch. The payout difference for that tier is also moved into Escrow, and that tier is recorded as this commit's `maxTier`.
  - At reveal, the drawn tier is capped at `maxTier`. Escrow that goes unused returns to Free.

  Result: the order and timing of reveals no longer affect outcomes.
- **Odds in the UI are written as "up to"**, plus the current `maxTier` information (for example "Mythic available: yes/no") before the user pays.
- **Tiers and wallet contents:**

| Tier | Odds | Wallet contents (× price) | At 0.25 HYPE | Harvest weight |
|---|---|---|---|---|
| Common | 60% | 0.5× | 0.125 HYPE | 1 |
| Rare | 25% | 0.8× | 0.2 HYPE | 2 |
| Epic | 10% | 1.5× | 0.375 HYPE | 4 |
| Legendary | 4% | 3× | 0.75 HYPE | 10 |
| Mythic | 1% | 8× | 2 HYPE | 30 |

- **Expected value** is exactly 0.85×, equal to the Reserve's share. The Reserve's contents therefore fluctuate randomly. If the initial capital is small, high tiers will often be "unavailable".
- **Initial Reserve capital (real HYPE, optional, amount decided by the owner):**
  - Seeding is optional. The sale works with no seed, but high tiers are then often "unavailable".
  - About 19 HYPE (75 prices' worth at 0.25 HYPE per summon) is enough for roughly 10 concurrent batches that can still hit Mythic.
  - With less capital, high tiers will more often be "unavailable".
- **Sale closing:** anyone can call `closeSale()`:
  - once all 3,333 Shades are minted;
  - once the current wave still has room and nobody has summoned for **30 days**;
  - once the current wave is full and nobody has summoned for **90 days** (so a sale whose next wave never opens still ends).

  Opening a new wave restarts both timers. To stop an owner from keeping a quiet sale open indefinitely with tiny raises, `waveCap` can only grow by at least **333** at a time (or jump straight to 3,333), so the timers can be refreshed at most 10 times.

  Nothing can close the sale before the first summon. Closing ends summon and moves the Free Reserve (including the initial capital) to the Harvest Pool. This is the only way funds leave the Reserve other than reveals, and all of it lands with holders, not the owner. None of these paths needs the owner.

### 5.2 Shade wallet (ERC-6551, locked)
- The standard ERC-6551 registry. If it is not yet on Elysium, deploy it at the canonical address.
- `ShadeAccount` is a custom implementation:
  - It can **receive** HYPE.
  - `token()` and `owner()` follow the standard.
  - `execute` / `isValidSigner` **always reject**.
  - The only way funds leave: `payout(to)`, which only the `ShadeNFT` contract may call, during Ascend.
- In the MVP the wallet's contents are **native HYPE**. No token address is needed.
- Note: anyone can create another 6551 account for the same NFT. All UI and APIs **only** read the canonical account (our implementation + our salt).

### 5.3 Harvest (rewards)
- The pool receives 10% of every summon and 5% of every Ascend.
- **`harvest()`** can be called by anyone, at most once per **24 hours**.
  - The pool's undistributed balance is added to `accRewardPerWeight`.
  - The caller receives a **1%** bounty, capped at 0.1 HYPE.
- Rewards are **not** sent to 3,333 wallets in one transaction, because the gas would be too expensive. The accumulator pattern is used instead:
  - Each Shade has `pending = weight × (acc − debt)`.
  - `settle(tokenIds[])` (anyone may call) moves `pending` into the Shade's wallet.
  - Ascend runs `settle` automatically first.
- **Token fee share.** When the AETHROS token launches on Montra, 50% of the creator trading fees are forwarded to the Harvest Pool once a day by the keeper, and shared with every living Shade by tier weight. The other 50% goes to the project. The keeper forwards native HYPE from a dedicated fee wallet with plain transfers (the pool's `receive()` adds them to `undistributed`); there is no new contract. See `keeper/README.md`.
- The **Shade value** displayed anywhere = wallet balance + pending.
- **Socket for the token:** `setBooster(address)` is set by the owner **once**. The booster contract may call `setBoost(tokenId, bps)`, which settles first and then changes the weight. Effective weight = tier weight × bps / 10,000. Default 10,000.
- **Booster limits**, so the owner cannot drain the Pool through a booster:
  - `bps` is between **10,000** and **30,000** (1× to 3×), checked inside HarvestPool. A booster can only raise a Shade's weight, never cut it to shift rewards to other holders.
  - The booster address must be a **contract**, not an EOA.
  - The booster only becomes active **48 hours** after it is set, and this is announced through an event so holders have time to see it.

### 5.4 Ascend (cash out)
- The owner calls `ascend(tokenId)`. The sequence:
  1. Settle rewards.
  2. Burn the NFT.
  3. The Shade wallet sends **95%** of its balance to the owner and **5%** to the Harvest Pool.

### 5.5 Admin
The owner (an EOA at first, a multisig later) may only:
- pause summon or harvest, each pause lasting at most **7 days** (it lifts itself and cannot be extended while running; a new pause can start only 8 days after the previous one started, so every pause is followed by at least 1 unpaused day, even if the owner lifts it early), and unpause early,
- set the price before the first summon,
- raise `waveCap`,
- seed the Reserve,
- set the booster once,
- set the metadata base URI.

`withdrawTreasury()` is callable by anyone and always pays the immutable Treasury address.

There is no function of any kind to withdraw funds from the Reserve, the Pool, or a Shade wallet.

Ownership of the NFT, the Pool and the Urn moves in two steps (`transferOwnership` then `acceptOwnership` by the new owner), and `renounceOwnership` always reverts. A lost or wrong owner address therefore cannot freeze funds: closing the sale, paying the Treasury and the end of a pause all work without the owner.

ERC-2981 royalty of **5%** goes to the Treasury.

### 5.6 Obol Points (Season 1)
Points give holders a reason to summon early and hold. At the AETHROS token launch on Montra, the airdrop allocation will be based on points; the allocation itself is announced separately, and the site never promises an amount. Points are web-only: no contract, no database, everything is recomputed from chain.

- **Rate.** Each Shade earns its tier's harvest weight in points per day: Common 1, Rare 2, Epic 4, Legendary 10, Mythic 30.
- **Per second.** Points accrue continuously: `weight × seconds held / 86,400`. The math is exact bigint on seconds (the raw unit is one weight-second); the UI shows two decimals, rounded toward zero.
- **Who earns.** The address holding the Shade, from the timestamp of the `Transfer` into it (a mint is a `Transfer` from `0x0`) to the timestamp of the `Transfer` out, or now.
  - On a transfer the seller keeps everything earned so far; the buyer starts from the transfer.
  - Ascend burns the Shade: accrual stops, earned points stay.
  - Moving a Shade between your own wallets creates nothing extra. Time held is time held, so there is nothing to game.
- **Season 1** starts at the first mint and ends at `NEXT_PUBLIC_POINTS_SNAPSHOT` (ISO-8601).
  - Unset: the site shows "Snapshot date announced on X" and points keep accruing.
  - Set: accrual stops at that time. The site counts down to it, then shows "Season 1 closed". A Shade minted after the snapshot earns nothing.
- **Data.** ShadeNFT `Transfer` logs from `deployBlock` to the head (chunked `scanLogs`), `tierOf` for each minted id (immutable, cached forever; it does not revert for burned ids because the tier is never cleared), and each event's L2 block timestamp from `eth_getBlockByNumber`. "Now" is the later of wall-clock time and the head block's timestamp.
- **Engine.** `web/lib/points.ts` holds the rules and the pure `computePoints(events, tiers, now, snapshot)`. `web/lib/points-server.ts` keeps an in-memory ledger per network (cursor, events, timestamps, tiers) so each refresh only scans new blocks.
- **API.** `GET /api/points` returns the season, snapshot, totals, holder count and the top 100 (points descending, ties by address ascending). `GET /api/points/[address]` returns points, rank, current rate and every Shade the address has held; 400 for an invalid address, 200 with zero for an unknown one. Both answer `{ launched: false }` before deploy and are cached `s-maxage=60, stale-while-revalidate=300`.

## 6. Contracts (Foundry, Solidity)

| Contract | Role |
|---|---|
| `ShadeNFT` | ERC-721 + ERC-2981. Stores `tier` and `seed` per token. Mint only from the Urn. Has `ascend()` |
| `ShadeAccount` | The locked 6551 implementation (§5.2) |
| `ERC6551Registry` | The standard registry (use the existing one, or deploy) |
| `SummoningUrn` | `commit` / `reveal`, Reserve, payment split, tier capping |
| `HarvestPool` | Accumulator, `harvest`, `settle`, bounty, booster |

**Required tests:**
- The tier distribution approaches the odds in the table.
- Escrow + Free always equals the Reserve balance, and is never negative.
- `maxTier` is locked at commit time, so reveal order does not change the outcome.
- `closeSale` can only be called under its conditions, and Escrow still in flight stays safe.
- The booster cannot go below 1× or above 3×, cannot be an EOA, and is not active before 48 hours.
- Every fund path keeps working with the owner gone; pauses expire after 7 days.
- An expired commit becomes Common, not a refund.
- A Shade wallet cannot be drained except through Ascend.
- The owner cannot withdraw the Reserve or the Pool.
- Harvest accounting stays correct after transfer, ascend, and boost.

## 7. Frontend and API

**Stack:** Next.js (App Router), wagmi/viem, RainbowKit. The Elysium chain is defined manually. Hosted on Vercel.

**Pages:**
1. **Summon.** Pick a quantity, then commit. Once the target block has passed, reveal happens automatically. The animation: the urn cracks, the Shade emerges with an effect matching its tier.
2. **My Shades.** A gallery of the user's Shades, with value (balance + pending), a Settle button, and an Ascend button.
3. **Harvest.** A countdown to the next harvest, the pool balance, and the `harvest()` button with its bounty.
4. **Collection.** All Shades, a leaderboard of the highest-value Shades, and statistics: total summons, Reserve contents, total HYPE locked.
5. **Points.** Obol Points Season 1 (§5.6): the connected wallet's points, rank, live rate and per-Shade breakdown, the rate table, the rules and the top 100.

**Keeper:** a Node + viem script for auto-reveal (§5.1) and for calling `harvest()` daily.

**What the owner needs to prepare:**
- Wallet addresses for the owner and the Treasury.
- Mainnet HYPE for:
  - Reserve capital (the amount is the owner's decision),
  - deploy gas (small),
  - a small balance for the keeper.
- Empty wallets dedicated to the deployer and the keeper. Their private keys are stored locally in a `.env` file and never sent to chat.

**Metadata API:**
- `/api/meta/[id]` returns standard OpenSea JSON.
- `/api/card/[id]` returns a dynamic 1000×1000 card PNG: the full-bleed art in a thin tier-coloured frame, `№ 0003`, and a band with the tier, the `◈ HYPE value` and how many times it has been harvested. The image is rendered from the onchain `seed` and the live balance; it is the metadata `image`.
- `/api/pfp/[id]` returns the art alone (1024×1024, no frame or text) for use as a profile picture.

## 8. Art

- **Style: "Porcelain Shades".** Flat vector illustration on a shared 1024×1024 canvas: one ink line, cel shading with one shadow tone per material, and a cyan rim light from above (the Aether). A white hooded shroud, a void face with glowing eyes, and Charon's obol bitten in the teeth.
- **Tier = coin metal + aura:** bronze obol (Common), silver drachma (Rare), electrum with wisp flames (Epic), gold stater with a gold rim (Legendary), radiant aether coin on the Aether background (Mythic).
- **Layers** (composited in this order; names and counts in `art/manifest.json`): background, aura, shroud, eyes, obol, head, neck, item. Aura and obol equal the tier; head, neck and item can be None.
- **Traits are derived from the onchain `seed`** (`web/lib/traits.ts`), with every count and rule read from the manifest. There is no need to pre-generate 3,333 images. At most two of head, neck and item are shown (`rules.accessoryCap`), so a Shade never carries more than four visible traits. The two rare scenes (Trading Floor Ruins, Temple) come from a basis-point roll, about 3% each; the Aether background belongs to Mythics only. `art/derive.mjs` is the reference derivation (the preview uses it), and the web port is tested against it.
- **Production:** the SVG sources are generated deterministically by `art/build-layers.mjs` and checked by `art/check-layers.mjs`. Trait counts must be final before mint, because derivation is a modulo of the counts.
- **AETHROS logo and wordmark:** a struck gold obol with a Shade in relief, and stroke-built lapidary capitals.

## 9. One-day schedule and cut order

| Hour | Work |
|---|---|
| 0–1 | Repo setup. Verify chain ID, RPC, `ArbSys`, and the 6551 registry on mainnet (read-only, plus a local fork) |
| 1–5 | Contracts + tests |
| 1–4 | (in parallel) Art layers and logo |
| 5–6 | End-to-end test on a local mainnet fork (Anvil). Deploy to mainnet **after the owner says "go"**. Verify on the explorer |
| 6–10 | Frontend |
| 10–11 | Dynamic card API |
| 11–12 | End-to-end test, polish, deploy to Vercel |

**If time runs out, cut in this order:**
1. The leaderboard on the Collection page.
2. The summon animation (replaced by a plain reveal).
3. The booster (leave only the interface).

Summon, the locked wallet, Harvest, and Ascend **must not** be cut.

## 10. Risks

- **The sequencer can peek at commit-reveal results.** This must be stated plainly in the docs.
- **The contracts are unaudited and go straight to mainnet.** This is the biggest risk. Mitigation is in §12.
- **`ArbSys` behavior on Elysium's Orbit chain has not been checked.** Plain `block.prevrandao` and `blockhash` **cannot** be used as a fallback, because on Arbitrum both are unsafe. If `arbBlockHash` turns out to fail, the fallback is approach C:
  - the keeper server signs the seed,
  - the contract verifies the signature,
  - the drawbacks are stated plainly in the docs.

  This is checked in the first hour, before the contracts are written.
- **Gacha falls into gambling territory.** For the MVP: a disclaimer, plus a checkbox "I am 18+ and not from a restricted region" before the first summon. There is no geo-IP blocking yet. These rules must be reviewed again before mainnet.
- **An Anvil fork does not run the `ArbSys` precompile exactly like the real chain.** `arbBlockNumber` and `arbBlockHash` are checked with read-only `eth_call`s against the mainnet RPC. In local tests, `ArbSys` is mocked.

## 10a. Randomness and known limitations

Genesis keeps approach A: each Shade's seed is `keccak256(arbBlockHash(target), commitId, user, i)`, where `target` is the L2 block two blocks after the commit. This is the best randomness available on Elysium today (there is no VRF or oracle), but it is not unpredictable to everyone:

- **The sequencer can see outcomes.** The Elysium sequencer orders transactions and produces blocks, so it knows a target block's hash before anyone else and could in principle choose which transactions go into that block. Users must trust the sequencer not to do this.
- **A sophisticated actor can try to grind on a quiet chain.** When Elysium is quiet, blocks are produced on demand. Someone running their own node could compute the outcome of a commit as soon as its target block exists and try to influence what ends up in that block (for example by submitting or withholding their own transactions at the right moment). This takes infrastructure and timing that ordinary users do not have, and it only shifts odds within the tier cap locked at commit.
- **Late reveals are all Common.** After 256 blocks the hash is no longer readable and every Shade of that commit is Common. The keeper reveals well inside this window; anyone can reveal too.
- **Exposure is limited by the wave cap.** The Genesis wave is capped at **333 Shades**, at most 5 per transaction, and each commit's best tier is capped by what the free Reserve can cover. This bounds how much value any grinding strategy could extract before the design is reviewed again.

These limits are disclosed in the README and must be published on the site before launch. Raising `waveCap` past Genesis waits for an independent review (§12).

## 11. Left to the builder

- Repo structure and file names.
- Libraries (OpenZeppelin, solady, and similar).
- Animation and UI details beyond the flows written above.
- How to render the card (satori / `@vercel/og` / canvas).
- Gas tuning.

## 12. Guarded launch (mainnet without a testnet)

The owner decided to deploy straight to mainnet. For that reason the contracts carry extra safeguards.

**Safeguards in the contracts:**
- **Cap per wave.** The owner sets `waveCap`, the limit on how many Shades can be summoned. The first wave is **333 Shades** ("Genesis"). The cap can only be raised, never lowered, and never goes past 3,333. Each raise must be at least **333** (`MIN_WAVE_STEP`) or go straight to 3,333. This bounds how often a new wave can restart the sale-close timers.
- **Per-transaction limit** during the Genesis phase: at most **5 summons per tx**.
- **Emergency pause** for summon and harvest, lifting itself after at most 7 days, with at least 1 unpaused day between two pauses. Reveal, settle and Ascend can **never** be paused, so holders can always exit with their funds.
- **The owner still has no function** to withdraw the Reserve, the Pool, or the contents of a Shade wallet.

**Before deploy:**
- All Foundry tests pass, including fuzz and invariant tests (Escrow + Free = Reserve balance, wallets cannot be drained, the owner cannot withdraw funds).
- One full end-to-end round on a mainnet fork: summon, reveal by the keeper, harvest, ascend.

**At deploy:**
- The deploy runs with the key from the owner's local `.env` file.
- Transactions that spend HYPE (deploy gas and the Reserve capital deposit) **are only run after the owner confirms the amount in chat**.

**After Genesis:** an independent code review or audit first, and only then is `waveCap` raised.
