// Server-side Obol Points engine. Keeps one incremental ledger per network in memory: the
// ShadeNFT Transfer history scanned so far (with block timestamps and tiers), so each refresh only
// reads blocks after the last one scanned. Results are recomputed from the ledger and cached
// briefly; the routes add CDN caching on top. No database: a cold instance rebuilds from chain.
import { shadeNftAbi } from "./abi";
import { network } from "./chain";
import { tryDeployment } from "./contracts";
import { advanceCursor, resolveStartBlock, type LogCursor } from "./logs";
import {
  computePoints,
  formatPoints,
  LEADERBOARD_SIZE,
  POINTS_SNAPSHOT,
  rankHolders,
  SEASON,
  shadesOf,
  type HolderPoints,
  type PointEvent,
  type PointsAccount,
  type PointsBoard,
  type RankedHolder,
} from "./points";
import { publicClient } from "./shade";

const TTL_MS = 15_000;
/** Block headers fetched in parallel per batch when timestamps are missing. */
const BLOCK_BATCH = 16;
/** Calldata bytes per multicall batch for tierOf reads. */
const BATCH_BYTES = 48_000;
const ZERO = "0x0000000000000000000000000000000000000000";

type Ledger = {
  key: string;
  cursor: LogCursor<PointEvent>;
  /** Block number → unix seconds. Block timestamps never change, so entries are kept. */
  times: Map<bigint, bigint>;
  /** Token id → tier. Tier is set at mint and never changes (tierOf does not revert for burned ids). */
  tiers: Map<bigint, number>;
};

let ledger: Ledger | undefined;

async function blockTimes(blocks: bigint[], times: Map<bigint, bigint>): Promise<void> {
  const missing = [...new Set(blocks)].filter((b) => !times.has(b));
  for (let i = 0; i < missing.length; i += BLOCK_BATCH) {
    const batch = missing.slice(i, i + BLOCK_BATCH);
    // eth_getBlockByNumber: on an Orbit chain `timestamp` is the L2 block timestamp.
    const headers = await Promise.all(batch.map((blockNumber) => publicClient.getBlock({ blockNumber })));
    headers.forEach((h, k) => times.set(batch[k], h.timestamp));
  }
}

async function mintTiers(nft: `0x${string}`, ids: bigint[], tiers: Map<bigint, number>): Promise<void> {
  const missing = [...new Set(ids)].filter((id) => !tiers.has(id));
  if (!missing.length) return;
  const res = await publicClient.multicall({
    allowFailure: false,
    batchSize: BATCH_BYTES,
    contracts: missing.map((id) => ({ address: nft, abi: shadeNftAbi, functionName: "tierOf", args: [id] }) as const),
  });
  missing.forEach((id, i) => tiers.set(id, Number(res[i])));
}

type Computed = {
  block: bigint;
  asOf: bigint;
  startedAt: bigint | null;
  holders: Map<string, HolderPoints>;
  ranked: RankedHolder[];
  rank: Map<string, number>;
  total: bigint;
  totalRate: number;
};

async function refresh(): Promise<Computed | null> {
  const d = tryDeployment();
  if (!d) return null;
  const key = `${network}:${d.nft.toLowerCase()}`;
  const prev = ledger?.key === key ? ledger : { key, cursor: undefined, times: new Map<bigint, bigint>(), tiers: new Map<bigint, number>() };
  const times = prev.times;
  const tiers = prev.tiers;

  const head = await publicClient.getBlock();
  const latest = head.number;
  const start = resolveStartBlock(process.env.NEXT_PUBLIC_START_BLOCK, d.deployBlock);
  const event = shadeNftAbi.find((x) => x.type === "event" && x.name === "Transfer")!;

  // Each chunk is enriched before it counts as scanned; a failure keeps the previous cursor, while
  // timestamps and tiers already read stay cached for the retry.
  const cursor = await advanceCursor(prev.cursor, start, latest, async (fromBlock, toBlock) => {
    const logs = await publicClient.getLogs({ address: d.nft, event, fromBlock, toBlock, strict: true });
    if (!logs.length) return [];
    await blockTimes(
      logs.map((l) => l.blockNumber),
      times,
    );
    await mintTiers(
      d.nft,
      logs.filter((l) => l.args.from.toLowerCase() === ZERO).map((l) => l.args.tokenId),
      tiers,
    );
    return logs.map((l) => ({
      id: l.args.tokenId,
      from: l.args.from.toLowerCase(),
      to: l.args.to.toLowerCase(),
      timestamp: times.get(l.blockNumber)!,
      block: l.blockNumber,
      logIndex: l.logIndex,
    }));
  });
  ledger = { key, cursor, times, tiers };

  // Accrue up to the later of wall-clock time and the chain head, so a fork whose clock runs ahead
  // never sees a holding that starts in the future.
  const wall = BigInt(Math.floor(Date.now() / 1000));
  const asOf = head.timestamp > wall ? head.timestamp : wall;
  const holders = computePoints(cursor.items, tiers, asOf, POINTS_SNAPSHOT);
  const ranked = rankHolders(holders);
  const rank = new Map(ranked.map((r, i) => [r.address, i + 1]));
  let startedAt: bigint | null = null;
  for (const e of cursor.items) if (e.from === ZERO && (startedAt === null || e.timestamp < startedAt)) startedAt = e.timestamp;
  return {
    block: cursor.scannedTo,
    asOf,
    startedAt,
    holders,
    ranked,
    rank,
    total: ranked.reduce((a, r) => a + r.points, 0n),
    totalRate: ranked.reduce((a, r) => a + r.ratePerDay, 0),
  };
}

let memo: { at: number; value: Promise<Computed | null> } | undefined;

/** Cached for TTL_MS per server instance; concurrent requests share one refresh; failures are not cached. */
function read(): Promise<Computed | null> {
  const now = Date.now();
  if (memo && now - memo.at < TTL_MS) return memo.value;
  const value = refresh();
  memo = { at: now, value };
  value.catch(() => {
    if (memo?.value === value) memo = undefined;
  });
  return value;
}

const snapshotIso = () => (POINTS_SNAPSHOT === null ? null : new Date(Number(POINTS_SNAPSHOT) * 1000).toISOString());

export async function readPointsBoard(): Promise<PointsBoard> {
  const c = await read();
  if (!c) return { launched: false };
  return {
    launched: true,
    season: SEASON,
    snapshot: snapshotIso(),
    closed: POINTS_SNAPSHOT !== null && c.asOf >= POINTS_SNAPSHOT,
    startedAt: c.startedAt === null ? null : Number(c.startedAt),
    asOf: Number(c.asOf),
    totalPoints: formatPoints(c.total, false),
    totalPointsRaw: c.total.toString(),
    totalRatePerDay: c.totalRate,
    holders: c.ranked.length,
    top: c.ranked.slice(0, LEADERBOARD_SIZE).map((r) => ({
      address: r.address,
      points: formatPoints(r.points, false),
      pointsRaw: r.points.toString(),
      ratePerDay: r.ratePerDay,
      shades: r.shades,
    })),
    updatedAtBlock: c.block.toString(),
  };
}

/** Points for one (checksummed) address; an unknown address answers with zero. */
export async function readPointsAccount(address: `0x${string}`): Promise<PointsAccount> {
  const c = await read();
  if (!c) return { launched: false };
  const key = address.toLowerCase();
  const h = c.holders.get(key);
  const raw = h?.points ?? 0n;
  return {
    launched: true,
    address,
    points: formatPoints(raw, false),
    pointsRaw: raw.toString(),
    rank: c.rank.get(key) ?? null,
    holders: c.ranked.length,
    ratePerDay: h?.ratePerDay ?? 0,
    asOf: Number(c.asOf),
    snapshot: snapshotIso(),
    shades: shadesOf(h),
    updatedAtBlock: c.block.toString(),
  };
}
