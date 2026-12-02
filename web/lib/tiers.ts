// Tier table, mirrored from SummoningUrn (odds, payout multiples) and HarvestPool (weights).

export const TIER_NAMES = ["Common", "Rare", "Epic", "Legendary", "Mythic"] as const;
export type TierName = (typeof TIER_NAMES)[number];

export type TierInfo = {
  id: number;
  name: TierName;
  /** Odds in basis points of 10,000. */
  oddsBps: number;
  /** Wallet contents as basis points of the summon price. */
  multBps: number;
  /** Harvest weight. */
  weight: number;
  /** Accent colour used across the UI. */
  color: string;
};

export const TIERS: readonly TierInfo[] = [
  { id: 0, name: "Common", oddsBps: 6000, multBps: 5000, weight: 1, color: "#a9b6c8" },
  { id: 1, name: "Rare", oddsBps: 2500, multBps: 8000, weight: 2, color: "#5eead4" },
  { id: 2, name: "Epic", oddsBps: 1000, multBps: 15000, weight: 4, color: "#c4b5fd" },
  { id: 3, name: "Legendary", oddsBps: 400, multBps: 30000, weight: 10, color: "#f6d36b" },
  { id: 4, name: "Mythic", oddsBps: 100, multBps: 80000, weight: 30, color: "#d9fbff" },
];

export const tierInfo = (tier: number): TierInfo => TIERS[Math.max(0, Math.min(TIERS.length - 1, tier))];

/** Wallet value of one Shade of `tier` at `price` wei, exactly as the Urn computes it. */
export const tierValue = (price: bigint, tier: number): bigint => (price * BigInt(tierInfo(tier).multBps)) / 10_000n;

/** "60%", "4%", "0.5×" style labels. */
export const oddsLabel = (bps: number): string => `${(bps / 100).toString()}%`;
export const multLabel = (bps: number): string => `${(bps / 10_000).toString()}×`;

export type TierAvailability = TierInfo & { available: boolean };

/**
 * Per-tier availability for a batch, given `currentMaxTier(count)`. Tiers above the cap are
 * temporarily unavailable because the free Reserve cannot cover them. An unknown cap
 * (still loading) reports every tier as unavailable rather than guessing.
 */
export function tierAvailability(maxTier: number | undefined): TierAvailability[] {
  return TIERS.map((t) => ({ ...t, available: maxTier !== undefined && t.id <= maxTier }));
}

/** Ascend pays 95% of the wallet after settling; the 5% fee is floored like ShadeAccount.payout. */
export function ascendPayout(value: bigint): bigint {
  return value - (value * 500n) / 10_000n;
}
