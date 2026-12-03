// Collection-wide statistics, read server-side and cached so pages do not hammer the RPC.
// The same supply-wide ownerOf sweep also answers "which Shades does this address hold".
import { harvestPoolAbi, shadeNftAbi, summoningUrnAbi } from "./abi";
import { tryDeployment } from "./contracts";
import { revertName } from "./errors";
import { advanceCursor, resolveStartBlock, type LogCursor } from "./logs";
import { publicClient } from "./shade";

const multicall3Abi = [
  {
    type: "function",
    name: "getEthBalance",
    stateMutability: "view",
    inputs: [{ name: "addr", type: "address" }],
    outputs: [{ name: "balance", type: "uint256" }],
  },
] as const;

/** Bytes of calldata per multicall batch; large enough to keep a full collection to a few dozen calls. */
const BATCH_BYTES = 48_000;
const TTL_MS = 30_000;
const LEADERBOARD_SIZE = 10;

export type LeaderEntry = { id: string; tier: number; owner: string; value: string };

export type Stats =
  | { launched: false }
  | {
      launched: true;
      updatedAt: number;
      price: string;
      waveCap: number;
      reserved: string;
      maxPerTx: number;
      paused: boolean;
      closed: boolean;
      reserve: string;
      escrowed: string;
      freeReserve: string;
      totalMinted: string;
      liveShades: number;
      locked: string;
      pendingTotal: string;
      tierCounts: number[];
      poolUndistributed: string;
      lastHarvest: string;
      harvestCount: string;
      /** Commits ever made (one per summon transaction). */
      summons: string;
      /** HYPE distributed to Shades by every harvest so far, net of bounties; null if the log scan failed. */
      harvestPaid: string | null;
      leaderboard: LeaderEntry[];
    };

/** Shades held per owner (lowercase address), from the same sweep, plus the block it started at. */
export type Holdings = { block: bigint; byOwner: Map<string, bigint[]> };

type Snapshot = { stats: Stats; holdings: Holdings | null };

type MulticallSlot = { status: "success"; result: unknown; error?: undefined } | { status: "failure"; error: unknown; result?: undefined };

/**
 * One ownerOf result from the sweep. Only a revert with ERC721NonexistentToken means the Shade was
 * burned by Ascend; any other failure (RPC trouble, a call that ran out of gas inside the
 * multicall) throws, so the whole sweep fails and nothing wrong is cached.
 */
export function ownerSlot(r: MulticallSlot): { kind: "live"; owner: string } | { kind: "burned" } {
  if (r.status === "success") return { kind: "live", owner: r.result as string };
  if (revertName(r.error) === "ERC721NonexistentToken") return { kind: "burned" };
  throw r.error instanceof Error ? r.error : new Error("ownerOf failed");
}

function must<T>(r: MulticallSlot, what: string): T {
  if (r.status === "success") return r.result as T;
  throw r.error instanceof Error ? r.error : new Error(`${what} failed`);
}

async function load(): Promise<Snapshot> {
  const d = tryDeployment();
  if (!d) return { stats: { launched: false }, holdings: null };
  const urn = { address: d.urn, abi: summoningUrnAbi } as const;
  const nft = { address: d.nft, abi: shadeNftAbi } as const;
  const pool = { address: d.pool, abi: harvestPoolAbi } as const;

  // Taken before any read, so a client can scan Transfer logs from here to catch anything newer.
  const block = await publicClient.getBlockNumber();
  const [price, waveCap, reserved, maxPerTx, paused, closed, reserve, escrowed, freeReserve, totalMinted, undistributed, lastHarvest, harvestCount, commitCount] =
    await publicClient.multicall({
      allowFailure: false,
      contracts: [
        { ...urn, functionName: "price" },
        { ...urn, functionName: "waveCap" },
        { ...urn, functionName: "reserved" },
        { ...urn, functionName: "maxPerTx" },
        { ...urn, functionName: "paused" },
        { ...urn, functionName: "closed" },
        { ...urn, functionName: "reserve" },
        { ...urn, functionName: "escrowed" },
        { ...urn, functionName: "freeReserve" },
        { ...nft, functionName: "totalMinted" },
        { ...pool, functionName: "undistributed" },
        { ...pool, functionName: "lastHarvest" },
        { ...pool, functionName: "harvestCount" },
        { ...urn, functionName: "commitCount" },
      ],
    });
  const harvestPaid = await harvestPaidOut(d.pool, resolveStartBlock(process.env.NEXT_PUBLIC_START_BLOCK, d.deployBlock), block);

  const ids = Array.from({ length: Number(totalMinted) }, (_, i) => BigInt(i + 1));
  const perShade = ids.length
    ? await publicClient.multicall({
        allowFailure: true,
        batchSize: BATCH_BYTES,
        contracts: ids.flatMap((id) => [
          { ...nft, functionName: "ownerOf", args: [id] } as const,
          { ...nft, functionName: "accountOf", args: [id] } as const,
          { ...nft, functionName: "tierOf", args: [id] } as const,
          { ...pool, functionName: "pending", args: [id] } as const,
        ]),
      })
    : [];

  const live: Array<{ id: bigint; owner: string; account: `0x${string}`; tier: number; pending: bigint }> = [];
  const byOwner = new Map<string, bigint[]>();
  ids.forEach((id, i) => {
    const [owner, account, tier, pending] = perShade.slice(i * 4, i * 4 + 4) as MulticallSlot[];
    const o = ownerSlot(owner);
    if (o.kind === "burned") return; // burned by Ascend
    const key = o.owner.toLowerCase();
    byOwner.set(key, [...(byOwner.get(key) ?? []), id]);
    live.push({
      id,
      owner: o.owner,
      account: must<`0x${string}`>(account, "accountOf"),
      tier: Number(must<number>(tier, "tierOf")),
      pending: must<bigint>(pending, "pending"),
    });
  });

  const multicall3 = publicClient.chain.contracts.multicall3.address;
  const balances = live.length
    ? await publicClient.multicall({
        allowFailure: false,
        batchSize: BATCH_BYTES,
        contracts: live.map((s) => ({ address: multicall3, abi: multicall3Abi, functionName: "getEthBalance", args: [s.account] }) as const),
      })
    : [];

  let locked = 0n;
  let pendingTotal = 0n;
  const tierCounts = [0, 0, 0, 0, 0];
  const values = live.map((s, i) => {
    const bal = balances[i] as bigint;
    locked += bal;
    pendingTotal += s.pending;
    tierCounts[s.tier] = (tierCounts[s.tier] ?? 0) + 1;
    return { ...s, value: bal + s.pending };
  });
  const leaderboard = values
    .sort((a, b) => (b.value > a.value ? 1 : b.value < a.value ? -1 : Number(a.id - b.id)))
    .slice(0, LEADERBOARD_SIZE)
    .map((s) => ({ id: s.id.toString(), tier: s.tier, owner: s.owner, value: s.value.toString() }));

  const stats: Stats = {
    launched: true,
    updatedAt: Date.now(),
    price: price.toString(),
    waveCap: Number(waveCap),
    reserved: reserved.toString(),
    maxPerTx: Number(maxPerTx),
    paused,
    closed,
    reserve: reserve.toString(),
    escrowed: escrowed.toString(),
    freeReserve: freeReserve.toString(),
    totalMinted: totalMinted.toString(),
    liveShades: live.length,
    locked: locked.toString(),
    pendingTotal: pendingTotal.toString(),
    tierCounts,
    poolUndistributed: undistributed.toString(),
    lastHarvest: lastHarvest.toString(),
    harvestCount: harvestCount.toString(),
    summons: commitCount.toString(),
    harvestPaid: harvestPaid === null ? null : harvestPaid.toString(),
    leaderboard,
  };
  return { stats, holdings: { block, byOwner } };
}

/** Running total of Harvested amounts, kept per pool so each refresh only scans new blocks. */
let harvestScan: { pool: string; cursor: LogCursor<bigint> } | undefined;

async function harvestPaidOut(pool: `0x${string}`, start: bigint, latest: bigint): Promise<bigint | null> {
  const event = harvestPoolAbi.find((x) => x.type === "event" && x.name === "Harvested")!;
  try {
    const prev = harvestScan?.pool === pool ? harvestScan.cursor : undefined;
    const cursor = await advanceCursor(prev, start, latest, async (fromBlock, toBlock) => {
      const logs = await publicClient.getLogs({ address: pool, event, fromBlock, toBlock, strict: true });
      return logs.map((l) => l.args.amount);
    });
    const total = cursor.items.reduce((a, b) => a + b, 0n);
    // Keep one running sum instead of every amount.
    harvestScan = { pool, cursor: { scannedTo: cursor.scannedTo, items: [total] } };
    return total;
  } catch {
    return null; // the headline stats still load; this one figure shows as unavailable
  }
}

let memo: { at: number; value: Promise<Snapshot> } | undefined;

/** Cached for TTL_MS per server instance; a failed read is not cached. */
function readSnapshot(): Promise<Snapshot> {
  const now = Date.now();
  if (memo && now - memo.at < TTL_MS) return memo.value;
  const value = load();
  memo = { at: now, value };
  value.catch(() => {
    if (memo?.value === value) memo = undefined;
  });
  return value;
}

export async function readStats(): Promise<Stats> {
  return (await readSnapshot()).stats;
}

export type Owned =
  | { launched: false }
  | { launched: true; updatedAt: number; block: string; ids: string[] };

/** Shade ids held by `owner` according to the cached sweep (same TTL as the stats). */
export async function readOwned(owner: string): Promise<Owned> {
  const snap = await readSnapshot();
  if (!snap.stats.launched || !snap.holdings) return { launched: false };
  const ids = snap.holdings.byOwner.get(owner.toLowerCase()) ?? [];
  return {
    launched: true,
    updatedAt: snap.stats.updatedAt,
    block: snap.holdings.block.toString(),
    ids: ids.map((id) => id.toString()),
  };
}
