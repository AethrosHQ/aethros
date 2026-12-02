// Harvest timing and bounty math, mirrored from HarvestPool.

export const HARVEST_INTERVAL = 86_400;
export const BOUNTY_CAP = 10n ** 17n; // 0.1 HYPE

/** Caller bounty for harvesting `undistributed` wei now: 1%, capped at 0.1 HYPE. */
export function bountyPreview(undistributed: bigint): bigint {
  const b = undistributed / 100n;
  return b > BOUNTY_CAP ? BOUNTY_CAP : b;
}

export type HarvestTiming = { ready: boolean; remaining: number; nextAt: number | null };

/**
 * When the next harvest opens, using chain time (seconds). `lastHarvest == 0` means the pool
 * has never been harvested, which is always ready.
 */
export function harvestTiming(lastHarvest: bigint | number, chainNow: number, interval = HARVEST_INTERVAL): HarvestTiming {
  const last = Number(lastHarvest);
  if (last === 0) return { ready: true, remaining: 0, nextAt: null };
  const nextAt = last + interval;
  const remaining = Math.max(0, nextAt - chainNow);
  return { ready: remaining === 0, remaining, nextAt };
}
