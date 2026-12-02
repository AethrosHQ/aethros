// Summon page state helpers (pure).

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
