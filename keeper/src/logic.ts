/** Blocks a target hash stays readable on-chain after the target. */
export const HASH_WINDOW = 256n;
export const POKE_AFTER_MS = 10_000;
export const HARVEST_INTERVAL_SEC = 86_400n;

export type RevealDecision = "wait" | "reveal" | "expired-reveal";

/**
 * A commit can be revealed once the chain is past its target block. After target + 256 the
 * hash is gone and the urn pays out Commons; the reveal must still be sent to finalize it.
 */
export function shouldReveal(target: bigint, arbBlock: bigint): RevealDecision {
  if (arbBlock <= target) return "wait";
  if (arbBlock > target + HASH_WINDOW) return "expired-reveal";
  return "reveal";
}

/** Poke only when something is waiting on a block and the chain has been quiet for more than 10s. */
export function shouldPoke(pendingCount: number, msSinceLastBlock: number): boolean {
  return pendingCount > 0 && msSinceLastBlock > POKE_AFTER_MS;
}

/** The pool allows one harvest per 24h; the very first one is allowed immediately. */
export function shouldHarvest(lastHarvest: bigint, nowSec: bigint): boolean {
  return lastHarvest === 0n || nowSec >= lastHarvest + HARVEST_INTERVAL_SEC;
}
