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

export const MIN_LOG_CHUNK = 100n;

/** Heuristic: does this RPC error text look like a getLogs range / result-size limit? */
export function isRangeLimitError(text: string): boolean {
  return /range|limit|too many|too large|exceed|10000|response size|query returned more/i.test(text);
}

/** Halve the log scan chunk, never below MIN_LOG_CHUNK. */
export function halveChunk(chunk: bigint): bigint {
  const h = chunk / 2n;
  return h < MIN_LOG_CHUNK ? MIN_LOG_CHUNK : h;
}

/** Pool reverts that just mean "nothing to harvest right now". Matched by error name. */
export function isQuietHarvestError(text: string): boolean {
  return /\b(TooSoon|NothingToHarvest)\b/.test(text);
}
