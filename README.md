# AETHROS

AETHROS is an NFT and gacha dApp on Elysium, an Arbitrum Orbit L2 that settles to HyperEVM and uses HYPE as its gas token.

Each **Shade** is an ERC-721 with its own locked ERC-6551 wallet that holds real HYPE. Shades are obtained through a commit-reveal gacha (**Summon**), earn rewards (**Harvest**), and can be cashed out by burning the NFT (**Ascend**). The full specification is in [docs/DESIGN.md](docs/DESIGN.md); verified chain facts are in [docs/chain.md](docs/chain.md).

A summon costs **0.25 HYPE** (the `SummoningUrn` default). A Shade wallet holds 0.5x to 8x that price, which is 0.125 to 2 HYPE.

> Status: pre-launch, unaudited. Use at your own risk.

## Randomness and known limitations

Summon tiers come from the hash of an Elysium L2 block chosen at commit time (two blocks later), read through the ArbSys precompile. There is no VRF or oracle on Elysium, so this randomness has known limits:

- **The sequencer can see outcomes.** It produces the blocks, so it knows a target block's hash first and could in principle order transactions to influence it.
- **On a quiet chain a sophisticated actor could try to grind.** Blocks are produced on demand, so someone running their own node could compute outcomes as soon as a target block exists and try to influence what goes into it. This only shifts odds within the tier cap fixed at commit.
- **The Genesis wave cap limits exposure.** Genesis is capped at 333 Shades (at most 5 per transaction), and each commit's best tier is capped by what the Reserve can cover.
- **Reveal within 256 blocks.** After that the block hash is gone and every Shade in the summon becomes Common. A keeper reveals automatically, and anyone can reveal.

Holding a Shade earns **Obol Points** (Season 1) by tier and time held; points are planned to shape the AETHROS token airdrop. The rules are in [docs/DESIGN.md](docs/DESIGN.md#56-obol-points-season-1).

When the AETHROS token launches on Montra, 50% of its creator trading fees are forwarded to the Harvest Pool once a day by the keeper and shared with every living Shade by tier weight; the other 50% goes to the project.

Owner powers are narrow: summon and harvest pauses lift themselves after at most 7 days, ownership moves in two steps and cannot be renounced, and closing the sale or paying the treasury never needs the owner. Details are in [docs/DESIGN.md](docs/DESIGN.md) (§5, §10a); the launch steps are in [docs/launch-checklist.md](docs/launch-checklist.md).

## Layout

| Path | Contents |
|---|---|
| `contracts/` | Foundry project: Solidity contracts, tests, deploy scripts |
| `keeper/` | Node + viem bot that auto-reveals commits and calls `harvest()` |
| `web/` | Next.js frontend and metadata/card API |
| `art/` | Vector Shade layers (1024x1024, SVG sources), manifest and the shared trait derivation (`derive.mjs`); the logo and wordmark are in `web/public/brand/` |

## Contracts

Requires [Foundry](https://book.getfoundry.sh/). Dependencies are vendored in `contracts/lib`.

```sh
cd contracts
cp .env.example .env   # fill in values; never commit .env
forge build
forge test
```

## Art

![Sample Shades](art/preview.png)

Every Shade is a "Porcelain Shade": a hooded burial shroud with a dark void for a face, two glowing eyes and Charon's obol clenched in its teeth, drifting upward toward the Aether. The art is flat vector illustration with one ink outline weight, cel shading (one shadow tone per material) and a cyan rim light from above. Gold is kept for value: the obol and Legendary-and-above gilding.

A Shade is composed from eight 1024x1024 layers, in order: background, aura, shroud, eyes, obol, head, neck and item. Every layer is hand-authored as SVG path data in `art/build-layers.mjs`, written to `art/svg/<layer>/<n>.svg` and rasterised to `web/public/layers/<layer>/<n>.png`. All character layers share one set of anchors, so any combination lines up, and a rebuild is byte for byte identical. Trait names and the trait rules live in `art/manifest.json`:

- the aura and the obol metal follow the tier (Common bronze, Rare silver, Epic electrum, Legendary gold, Mythic aether);
- the Aether background is reserved for Mythic;
- the Gilded shroud only appears from Legendary up;
- the held item is None about 40% of the time.

![Avatar-size check](art/preview-avatars.png)

```sh
cd art
npm install
npm run build     # redraw art/svg/*, web/public/layers/* and art/manifest.json
npm run check     # counts, sizes, RGBA, opacity rules, manifest rules
npm run preview   # composite sample Shades into art/preview.png and art/preview-avatars.png
```

## License

MIT, see [LICENSE](LICENSE).
