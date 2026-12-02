# AETHROS

AETHROS is an NFT and gacha dApp on Elysium, an Arbitrum Orbit L2 that settles to HyperEVM and uses HYPE as its gas token.

Each **Shade** is an ERC-721 with its own locked ERC-6551 wallet that holds real HYPE. Shades are obtained through a commit-reveal gacha (**Summon**), earn rewards (**Harvest**), and can be cashed out by burning the NFT (**Ascend**). The full specification is in [docs/DESIGN.md](docs/DESIGN.md); verified chain facts are in [docs/chain.md](docs/chain.md).

> Status: pre-launch, unaudited. Use at your own risk.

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
