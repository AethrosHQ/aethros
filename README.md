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

## License

MIT, see [LICENSE](LICENSE).
