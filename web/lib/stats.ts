// Collection-wide statistics, read server-side and cached so pages do not hammer the RPC.
import { harvestPoolAbi, shadeNftAbi, summoningUrnAbi } from "./abi";
import { tryDeployment } from "./contracts";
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
      leaderboard: LeaderEntry[];
    };

async function load(): Promise<Stats> {
  const d = tryDeployment();
  if (!d) return { launched: false };
  const urn = { address: d.urn, abi: summoningUrnAbi } as const;
  const nft = { address: d.nft, abi: shadeNftAbi } as const;
  const pool = { address: d.pool, abi: harvestPoolAbi } as const;

  const [price, waveCap, reserved, maxPerTx, paused, closed, reserve, escrowed, freeReserve, totalMinted, undistributed, lastHarvest, harvestCount] =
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
      ],
    });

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
  ids.forEach((id, i) => {
    const [owner, account, tier, pending] = perShade.slice(i * 4, i * 4 + 4);
    if (owner.status !== "success" || account.status !== "success") return; // burned by Ascend
    live.push({
      id,
      owner: owner.result as string,
      account: account.result as `0x${string}`,
      tier: tier.status === "success" ? Number(tier.result) : 0,
      pending: pending.status === "success" ? (pending.result as bigint) : 0n,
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

  return {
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
    leaderboard,
  };
}

let memo: { at: number; value: Promise<Stats> } | undefined;

/** Cached for TTL_MS per server instance; a failed read is not cached. */
export function readStats(): Promise<Stats> {
  const now = Date.now();
  if (memo && now - memo.at < TTL_MS) return memo.value;
  const value = load();
  memo = { at: now, value };
  value.catch(() => {
    if (memo?.value === value) memo = undefined;
  });
  return value;
}
