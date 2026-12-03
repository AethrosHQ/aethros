import { isAddress, type Address } from "viem";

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

/** Pool reverts that just mean "nothing to harvest right now", including a running pause. Matched by error name. */
export function isQuietHarvestError(text: string): boolean {
  return /\b(TooSoon|NothingToHarvest|EnforcedPause)\b/.test(text);
}

/** Block after which a commit's hash is gone and its reveal pays only Commons. */
export const revealDeadline = (target: bigint): bigint => target + HASH_WINDOW;

/**
 * The commits that can be revealed at `arbBlock`, most urgent first: ordered by blocks left
 * before the hash window closes (`target + 256 - arbBlock`). Expired commits (their outcome is
 * already all-Common, so nothing is lost by waiting) go last. Ties break by id.
 */
export function orderReveals<T extends { id: bigint; target: bigint }>(items: readonly T[], arbBlock: bigint): T[] {
  const ready = items.filter((x) => shouldReveal(x.target, arbBlock) !== "wait");
  const left = (x: T) => revealDeadline(x.target) - arbBlock;
  return ready.sort((a, b) => {
    const la = left(a);
    const lb = left(b);
    const ea = la < 0n;
    const eb = lb < 0n;
    if (ea !== eb) return ea ? 1 : -1;
    if (la !== lb) return la < lb ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export const DEFAULT_LOG_CHUNK = 5_000n;

/** LOG_CHUNK from the environment: an integer block span of at least MIN_LOG_CHUNK. */
export function parseLogChunk(raw: string | undefined): bigint {
  const v = raw?.trim();
  if (!v) return DEFAULT_LOG_CHUNK;
  if (!/^\d+$/.test(v) || BigInt(v) < MIN_LOG_CHUNK) {
    throw new Error(`LOG_CHUNK must be an integer of at least ${MIN_LOG_CHUNK}, got "${raw}"`);
  }
  return BigInt(v);
}

/** Below this the keeper logs a warning every few minutes: 0.05 HYPE. */
export const LOW_BALANCE_WEI = 50_000_000_000_000_000n;
export const isLowBalance = (balance: bigint): boolean => balance < LOW_BALANCE_WEI;

/** Log fast path chunks fetched per tick, so catching up never delays reveals for long. */
export const MAX_SCAN_CHUNKS_PER_TICK = 4;

/**
 * Next block range of the log fast path, or null when it is caught up (`scanned >= latest`) or the
 * tick already scanned `maxChunks` chunks. `scanned` is the last block already covered.
 */
export function nextScanRange(
  scanned: bigint,
  latest: bigint,
  chunk: bigint,
  chunksDone: number,
  maxChunks: number = MAX_SCAN_CHUNKS_PER_TICK,
): { from: bigint; to: bigint } | null {
  if (scanned >= latest || chunksDone >= maxChunks) return null;
  const from = scanned + 1n;
  const to = from + chunk - 1n < latest ? from + chunk - 1n : latest;
  return { from, to };
}

/**
 * First block of the log fast path: START_BLOCK when set, else the current head. The id walk
 * already covers history, so the fast path only needs to follow new blocks.
 */
export function resolveStartBlock(envRaw: string | undefined, head: bigint): bigint {
  const v = envRaw?.trim();
  if (v) {
    if (!/^\d+$/.test(v)) throw new Error(`START_BLOCK must be a block number, got "${envRaw}"`);
    return BigInt(v);
  }
  return head;
}

/** Gas limit for a reveal sent with an explicit nonce: the estimate plus 25%, rounded up. */
export const withGasBuffer = (estimate: bigint): bigint => (estimate * 125n + 99n) / 100n;

// ------------------------------------------------------------------ fee share

export const DEFAULT_FEE_POOL_BPS = 5_000;
export const DEFAULT_FEE_MIN_SPLIT_WEI = 100_000_000_000_000_000n; // 0.1 HYPE
export const DEFAULT_FEE_GAS_BUFFER_WEI = 20_000_000_000_000_000n; // 0.02 HYPE
export const DEFAULT_FEE_SPLIT_INTERVAL_SEC = 86_400;

/**
 * Splits the fee wallet's balance. `distributable = balance - gasBuffer`; below `minSplit` (or
 * when the buffer is not covered) there is nothing to do. The owner gets the remainder, so
 * `toPool + toOwner` always equals the distributable amount.
 */
export function computeFeeSplit(
  balance: bigint,
  gasBuffer: bigint,
  minSplit: bigint,
  poolBps: number,
): { toPool: bigint; toOwner: bigint } | null {
  const distributable = balance > gasBuffer ? balance - gasBuffer : 0n;
  if (distributable === 0n || distributable < minSplit) return null;
  const toPool = (distributable * BigInt(poolBps)) / 10_000n;
  return { toPool, toOwner: distributable - toPool };
}

export type FeeConfig = {
  feeWallet: Address;
  owner: Address;
  poolBps: number;
  minSplitWei: bigint;
  gasBufferWei: bigint;
  intervalSec: number;
};

type FeeEnv = Record<string, string | undefined>;

function parseUint(env: FeeEnv, name: string, fallback: bigint): bigint {
  const v = env[name]?.trim();
  if (!v) return fallback;
  if (!/^\d+$/.test(v)) throw new Error(`${name} must be a non-negative integer, got "${v}"`);
  return BigInt(v);
}

/**
 * Fee share configuration from the environment, validated. Returns null when the feature is off
 * (`FEE_WALLET_PK` unset). `feeWalletAddress` is derived from the key by the caller. Throws on
 * any invalid value so the keeper fails at startup rather than mid-run.
 */
export function parseFeeConfig(
  env: FeeEnv,
  ctx: { feeWalletAddress: Address | null; keeperAddress: Address; poolAddress: Address },
): FeeConfig | null {
  if (!env.FEE_WALLET_PK?.trim()) return null;
  if (!ctx.feeWalletAddress) throw new Error("FEE_WALLET_PK is not a valid private key");
  const owner = env.FEE_OWNER_ADDRESS?.trim();
  if (!owner) throw new Error("FEE_OWNER_ADDRESS is required when FEE_WALLET_PK is set");
  if (!isAddress(owner, { strict: false })) throw new Error(`FEE_OWNER_ADDRESS is not a valid address: "${owner}"`);
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  if (same(owner, ctx.poolAddress)) throw new Error("FEE_OWNER_ADDRESS must not be the HarvestPool");
  if (same(ctx.feeWalletAddress, ctx.keeperAddress)) throw new Error("FEE_WALLET_PK must be a different wallet from KEEPER_PK");
  const bpsRaw = env.FEE_POOL_BPS?.trim();
  let poolBps = DEFAULT_FEE_POOL_BPS;
  if (bpsRaw) {
    if (!/^\d+$/.test(bpsRaw) || Number(bpsRaw) > 10_000) {
      throw new Error(`FEE_POOL_BPS must be an integer from 0 to 10000, got "${bpsRaw}"`);
    }
    poolBps = Number(bpsRaw);
  }
  const intervalSec = Number(parseUint(env, "FEE_SPLIT_INTERVAL_SEC", BigInt(DEFAULT_FEE_SPLIT_INTERVAL_SEC)));
  return {
    feeWallet: ctx.feeWalletAddress,
    owner: owner as Address,
    poolBps,
    minSplitWei: parseUint(env, "FEE_MIN_SPLIT_WEI", DEFAULT_FEE_MIN_SPLIT_WEI),
    gasBufferWei: parseUint(env, "FEE_GAS_BUFFER_WEI", DEFAULT_FEE_GAS_BUFFER_WEI),
    intervalSec,
  };
}

/** A split is due once the interval has passed since the last attempt (the first one is due at once). */
export const feeSplitDue = (lastAtMs: number, nowMs: number, intervalSec: number): boolean =>
  lastAtMs === 0 || nowMs - lastAtMs >= intervalSec * 1000;

// ------------------------------------------------------------ Montra claim

export const DEFAULT_MONTRA_MIN_CLAIM_WEI = 50_000_000_000_000_000n; // 0.05 HYPE
/** Custom error selector of LaunchHook when the caller is not the pool's recipient. */
export const NOT_RECIPIENT_SELECTOR = "0x586d3357";

export type ClaimConfig = { token: Address; minClaimWei: bigint };

/**
 * Montra claim configuration. Returns null when the step is off: `MONTRA_TOKEN` unset, or the fee
 * share itself is off (`feeEnabled` false, i.e. no `FEE_WALLET_PK`). Throws on an invalid value.
 */
export function parseClaimConfig(env: FeeEnv, feeEnabled: boolean): ClaimConfig | null {
  const token = env.MONTRA_TOKEN?.trim();
  if (!token || !feeEnabled) return null;
  if (!isAddress(token, { strict: false })) throw new Error(`MONTRA_TOKEN is not a valid address: "${token}"`);
  return { token: token as Address, minClaimWei: parseUint(env, "MONTRA_MIN_CLAIM_WEI", DEFAULT_MONTRA_MIN_CLAIM_WEI) };
}

/** Send the claim only when the simulated payout reaches the minimum (and is not zero). */
export const shouldClaim = (simulated: bigint, min: bigint): boolean => simulated > 0n && simulated >= min;

/** Does this error text mean the caller is not the pool's recipient? */
export const isNotRecipientError = (text: string): boolean =>
  text.includes(NOT_RECIPIENT_SELECTOR) || /\bNotRecipient\b/i.test(text);
