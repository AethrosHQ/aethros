// Fixed protocol facts shown before launch, mirrored from the contracts (see docs/DESIGN.md).

/** ShadeNFT.MAX_SUPPLY: the hard cap across every wave. */
export const MAX_SUPPLY = 3_333;
/** SummoningUrn default `price` in wei: 0.25 HYPE. Used only before the contracts are live; live pages read `price()`. */
export const DEFAULT_PRICE_WEI = 250_000_000_000_000_000n;
/** The first wave cap. */
export const GENESIS_WAVE = 333;
/** The canonical ERC-6551 registry, the same address on every chain. */
export const ERC6551_REGISTRY = "0x000000006551c19487814612e58FE06813775758" as const;
