# AETHROS

AETHROS is an NFT and gacha dApp on Elysium, an Arbitrum Orbit L2 that settles to HyperEVM and uses HYPE as its gas token.

Each **Shade** is an ERC-721 with its own locked ERC-6551 wallet that holds real HYPE. Shades are obtained through a commit-reveal gacha (**Summon**), earn rewards (**Harvest**), and can be cashed out by burning the NFT (**Ascend**). The full specification is in [docs/DESIGN.md](docs/DESIGN.md); verified chain facts are in [docs/chain.md](docs/chain.md).

> Status: pre-launch, unaudited. Use at your own risk.

## Randomness and known limitations

Summon tiers come from the hash of an Elysium L2 block chosen at commit time (two blocks later), read through the ArbSys precompile. There is no VRF or oracle on Elysium, so this randomness has known limits:

- **The sequencer can see outcomes.** It produces the blocks, so it knows a target block's hash first and could in principle order transactions to influence it.
- **On a quiet chain a sophisticated actor could try to grind.** Blocks are produced on demand, so someone running their own node could compute outcomes as soon as a target block exists and try to influence what goes into it. This only shifts odds within the tier cap fixed at commit.
- **The Genesis wave cap limits exposure.** Genesis is capped at 333 Shades (at most 5 per transaction), and each commit's best tier is capped by what the Reserve can cover.
- **Reveal within 256 blocks.** After that the block hash is gone and every Shade in the summon becomes Common. A keeper reveals automatically, and anyone can reveal.

Owner powers are narrow: summon and harvest pauses lift themselves after at most 7 days, ownership moves in two steps and cannot be renounced, and closing the sale or paying the treasury never needs the owner. Details are in [docs/DESIGN.md](docs/DESIGN.md) (§5, §10a); the launch steps are in [docs/launch-checklist.md](docs/launch-checklist.md).

## Layout

| Path | Contents |
|---|---|
| `contracts/` | Foundry project: Solidity contracts, tests, deploy scripts |
| `keeper/` | Node + viem bot that auto-reveals commits and calls `harvest()` |
| `web/` | Next.js frontend and metadata/card API |
| `art/` | Pixel-art layers (48x48) and logo |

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

Every Shade is a 48x48 bust composed from eight layers (background, aura, body, outfit, eyes, mouth, head, item). The layers are drawn in code by `art/build-layers.mjs` from a fixed palette, so the PNGs in `web/public/layers/` can be rebuilt byte for byte. Trait names per index live in `art/manifest.json`.

```sh
cd art
npm install
npm run build     # redraw web/public/layers/* and art/manifest.json
npm run check     # sizes, RGBA, counts, opacity rules
npm run preview   # composite sample Shades into art/preview.png
```

## License

MIT, see [LICENSE](LICENSE).
