// Summon page state helpers (pure).
import { TIERS, tierInfo } from "./tiers";

export type UrnState = {
  price: bigint;
  waveCap: number;
  reserved: bigint;
  maxPerTx: number;
  paused: boolean;
  closed: boolean;
};

export type SummonBlock =
  | { kind: "closed" }
  | { kind: "paused" }
  | { kind: "soldOut" }
  | { kind: "waveRoom"; left: number }
  | { kind: "disconnected" }
  | { kind: "wrongChain" }
  | null;

/** Why a summon of `count` cannot be sent right now, or null if it can. */
export function summonBlock(
  urn: UrnState,
  count: number,
  wallet: { connected: boolean; rightChain: boolean },
): SummonBlock {
  if (urn.closed) return { kind: "closed" };
  if (urn.paused) return { kind: "paused" };
  const left = Math.max(0, urn.waveCap - Number(urn.reserved));
  if (left === 0) return { kind: "soldOut" };
  if (count > left) return { kind: "waveRoom", left };
  if (!wallet.connected) return { kind: "disconnected" };
  if (!wallet.rightChain) return { kind: "wrongChain" };
  return null;
}

export function summonBlockMessage(b: Exclude<SummonBlock, null>): string {
  switch (b.kind) {
    case "closed":
      return "The sale is closed. The Urn no longer summons.";
    case "paused":
      return "Summoning is paused for now.";
    case "soldOut":
      return "This wave is fully summoned. The next wave opens later.";
    case "waveRoom":
      return `Only ${b.left} Shade${b.left === 1 ? "" : "s"} left in this wave.`;
    case "disconnected":
      return "Connect a wallet to summon.";
    case "wrongChain":
      return "Switch your wallet to Elysium to summon.";
  }
}

/** Clamps a requested count to 1..max (max at least 1). */
export const clampCount = (n: number, max: number): number => Math.max(1, Math.min(Math.max(1, max), Math.floor(n) || 1));

/** How long after the target block passes before the page offers to reveal itself. */
export const REVEAL_GRACE_MS = 20_000;

export type RevealPhase = "waiting-block" | "waiting-keeper" | "fallback" | "revealed";

/**
 * Where a pending commit stands. `revealableSince` is the local time (ms) at which the page
 * first saw the reveal become possible, or null if it is not yet possible.
 */
export function revealPhase(revealed: boolean, revealableSince: number | null, now: number, grace = REVEAL_GRACE_MS): RevealPhase {
  if (revealed) return "revealed";
  if (revealableSince === null) return "waiting-block";
  return now - revealableSince >= grace ? "fallback" : "waiting-keeper";
}

/** Settle targets: the selected Shades with pending rewards, or every Shade with pending if none selected. */
export function settleTargets(shades: ReadonlyArray<{ id: bigint; pending: bigint }>, selected: ReadonlySet<bigint>): bigint[] {
  const pool = selected.size > 0 ? shades.filter((s) => selected.has(s.id)) : shades;
  return pool.filter((s) => s.pending > 0n).map((s) => s.id);
}

// ---------------------------------------------------------------- tier cap and EV

/**
 * Expected wallet value of one Shade, in basis points of the price, when its tier is capped at
 * `cap`: rolls above the cap pay the cap tier, exactly like the Urn. 8500 (0.85x) with every tier
 * open, down to 5000 (0.5x) when only Common is available.
 */
export function expectedValueBps(cap: number): number {
  let sum = 0;
  for (const t of TIERS) sum += t.oddsBps * tierInfo(Math.min(t.id, cap)).multBps;
  return sum / 10_000;
}

/** "0.85×" style label for a value in basis points of the price. */
export const evLabel = (bps: number): string => `${Number((bps / 10_000).toFixed(4)).toString()}×`;

// ------------------------------------------------------------- unrevealed commits

export type CommitStatus = "waiting" | "ready" | "expired" | "revealed";

/** Where a commit stands at L2 block `arbBlock` (null while unknown). Mirrors the Urn's 256-block hash window. */
export function commitStatus(revealed: boolean, target: bigint, arbBlock: bigint | null): CommitStatus {
  if (revealed) return "revealed";
  if (arbBlock === null || arbBlock <= target) return "waiting";
  return arbBlock > target + 256n ? "expired" : "ready";
}

// ------------------------------------------------------------ pending summon storage

/**
 * A summon the page is tracking across reloads: first the submitted transaction (saved as soon
 * as the wallet returns its hash, before any receipt), then the confirmed commit.
 */
export type StoredPending =
  | { kind: "tx"; hash: `0x${string}`; count: number; maxTier: number }
  | { kind: "commit"; id: bigint; target: bigint; count: number; maxTier: number; fromBlock: bigint };

export function serializePending(p: StoredPending): string {
  if (p.kind === "tx") return JSON.stringify(p);
  return JSON.stringify({ ...p, id: p.id.toString(), target: p.target.toString(), fromBlock: p.fromBlock.toString() });
}

const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const isDec = (v: unknown): v is string => typeof v === "string" && /^\d+$/.test(v);

/** Parses what `serializePending` wrote (or the older commit-only format); null for anything else. */
export function parseStoredPending(raw: string | null): StoredPending | null {
  if (!raw) return null;
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!j || typeof j !== "object" || !isInt(j.count) || !isInt(j.maxTier)) return null;
  if (j.kind === "tx") {
    if (typeof j.hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(j.hash)) return null;
    return { kind: "tx", hash: j.hash as `0x${string}`, count: j.count, maxTier: j.maxTier };
  }
  if ((j.kind === undefined || j.kind === "commit") && isDec(j.id) && isDec(j.target) && isDec(j.fromBlock)) {
    return { kind: "commit", id: BigInt(j.id), target: BigInt(j.target), count: j.count, maxTier: j.maxTier, fromBlock: BigInt(j.fromBlock) };
  }
  return null;
}
