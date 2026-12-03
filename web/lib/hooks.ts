"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Abi, ContractFunctionArgs, ContractFunctionName, TransactionReceipt } from "viem";
import { useAccount, useBlock, useConfig, usePublicClient, useReadContracts } from "wagmi";
import { simulateContract, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { harvestPoolAbi, shadeNftAbi, summoningUrnAbi } from "./abi";
import { activeChain } from "./chain";
import { useAddresses, useDeployment } from "./deployment-context";
import { friendlyError } from "./errors";
import { ARBSYS_ADDRESS, arbSysAbi } from "./arbsys";
import { advanceCursor, advanceRecent, resolveStartBlock, scanLogs, uniqueIds, type LogCursor } from "./logs";
import { commitStatus, type CommitStatus, type UrnState } from "./summon";

/** First block for log scans: NEXT_PUBLIC_START_BLOCK, else the recorded deploy block, else 0. */
export function useStartBlock(): bigint {
  const d = useDeployment();
  return resolveStartBlock(process.env.NEXT_PUBLIC_START_BLOCK, d?.deployBlock);
}

/**
 * Log cursors kept for the life of the page, keyed by chain + contract + filter, so each poll
 * only fetches blocks it has not seen. A new account or chain gets a new key, i.e. a fresh scan.
 */
const cursors = new Map<string, LogCursor<unknown>>();
export function getCursor<T>(key: string): LogCursor<T> | undefined {
  return cursors.get(key) as LogCursor<T> | undefined;
}
export function setCursor<T>(key: string, c: LogCursor<T>) {
  cursors.set(key, c as LogCursor<unknown>);
}

const multicall3Abi = [
  {
    type: "function",
    name: "getEthBalance",
    stateMutability: "view",
    inputs: [{ name: "addr", type: "address" }],
    outputs: [{ name: "balance", type: "uint256" }],
  },
] as const;

/** Local clock, ticking every `ms`. Null until mounted so server and client markup agree. */
export function useNow(ms = 1000): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Chain time in seconds, extrapolated locally between block polls (anvil warps move it). */
export function useChainNow(): number | null {
  const { data: block } = useBlock({ query: { refetchInterval: 10_000 } });
  const offset = useRef<number | null>(null);
  useEffect(() => {
    if (block) offset.current = Number(block.timestamp) - Date.now() / 1000;
  }, [block]);
  const now = useNow(1000);
  if (now === null || !block) return null;
  const off = offset.current ?? Number(block.timestamp) - now / 1000;
  return Math.floor(now / 1000 + off);
}

/** True when a wallet is connected on the active chain. */
export function useWalletState() {
  const { address, isConnected, chainId } = useAccount();
  return { address, connected: isConnected, rightChain: isConnected && chainId === activeChain.id };
}

export function useUrnState() {
  const { urn } = useAddresses();
  const c = { address: urn, abi: summoningUrnAbi } as const;
  const q = useReadContracts({
    allowFailure: false,
    contracts: [
      { ...c, functionName: "price" },
      { ...c, functionName: "waveCap" },
      { ...c, functionName: "reserved" },
      { ...c, functionName: "maxPerTx" },
      { ...c, functionName: "paused" },
      { ...c, functionName: "closed" },
      { ...c, functionName: "reserve" },
      { ...c, functionName: "escrowed" },
      { ...c, functionName: "freeReserve" },
    ],
    query: { refetchInterval: 8_000 },
  });
  const d = q.data;
  const state: (UrnState & { reserve: bigint; escrowed: bigint; freeReserve: bigint }) | undefined = d && {
    price: d[0],
    waveCap: Number(d[1]),
    reserved: d[2],
    maxPerTx: Number(d[3]),
    paused: d[4],
    closed: d[5],
    reserve: d[6],
    escrowed: d[7],
    freeReserve: d[8],
  };
  return { ...q, state };
}

export function usePoolState() {
  const { pool } = useAddresses();
  const c = { address: pool, abi: harvestPoolAbi } as const;
  const q = useReadContracts({
    allowFailure: false,
    contracts: [
      { ...c, functionName: "lastHarvest" },
      { ...c, functionName: "undistributed" },
      { ...c, functionName: "totalWeight" },
      { ...c, functionName: "harvestCount" },
      { ...c, functionName: "paused" },
    ],
    query: { refetchInterval: 10_000 },
  });
  const d = q.data;
  return {
    ...q,
    state: d && { lastHarvest: d[0], undistributed: d[1], totalWeight: d[2], harvestCount: d[3], paused: d[4] },
  };
}

export type OwnedShade = {
  id: bigint;
  tier: number;
  account: `0x${string}`;
  balance: bigint;
  pending: bigint;
  value: bigint;
  harvests: number;
};

type OwnedApi = { launched: false } | { launched: true; updatedAt: number; block: string; ids: string[] };

/** Candidate ids from the server's cached ownerOf sweep, or null when the API cannot answer. */
async function ownedFromApi(owner: string): Promise<{ ids: bigint[]; block: bigint } | null> {
  try {
    const res = await fetch(`/api/owned/${owner}`);
    if (!res.ok) return null;
    const j = (await res.json()) as OwnedApi;
    if (!j.launched) return null;
    return { ids: j.ids.map((x) => BigInt(x)), block: BigInt(j.block) };
  } catch {
    return null;
  }
}

/**
 * Shades currently held by `owner`. Candidates come from /api/owned (the server's cached,
 * supply-wide ownerOf sweep) plus Transfer logs to `owner` since that sweep's block, so a Shade
 * received in the last few seconds still shows. Only when the API fails does the page fall back
 * to scanning every Transfer to `owner` from the deploy block. A multicall of ownerOf then
 * confirms which are still held, and values are read in one more batch.
 */
export function useOwnedShades(owner: `0x${string}` | undefined) {
  const { nft, pool } = useAddresses();
  const client = usePublicClient();
  const start = useStartBlock();
  return useQuery({
    queryKey: ["owned-shades", nft, owner, start.toString()],
    enabled: !!owner && !!client,
    refetchInterval: 15_000,
    queryFn: async (): Promise<OwnedShade[]> => {
      if (!owner || !client) return [];
      const latest = await client.getBlockNumber();
      const transferEvent = shadeNftAbi.find((x) => x.type === "event" && x.name === "Transfer")!;
      const receivedIds = async (fromBlock: bigint, toBlock: bigint) => {
        const logs = await client.getLogs({ address: nft, event: transferEvent, args: { to: owner }, fromBlock, toBlock, strict: true });
        return logs.map((l) => l.args.tokenId);
      };

      let candidates: bigint[];
      const api = await ownedFromApi(owner);
      if (api) {
        // Top up with anything received after the sweep; a failed top-up just shows the sweep.
        const fresh = api.block <= latest ? await scanLogs(receivedIds, api.block, latest).catch(() => [] as bigint[]) : [];
        candidates = uniqueIds([...api.ids, ...fresh]);
      } else {
        // Fallback: received token ids only grow, so the scan resumes where the last poll stopped.
        const key = `transfers-to:${client.chain.id}:${nft.toLowerCase()}:${owner.toLowerCase()}:${start}`;
        const cursor = await advanceCursor(getCursor<bigint>(key), start, latest, receivedIds);
        setCursor(key, cursor);
        candidates = uniqueIds(cursor.items);
      }
      if (candidates.length === 0) return [];

      const owners = await client.multicall({
        allowFailure: true,
        contracts: candidates.map((id) => ({ address: nft, abi: shadeNftAbi, functionName: "ownerOf", args: [id] }) as const),
      });
      const held = candidates.filter(
        (_, i) => owners[i].status === "success" && (owners[i].result as string).toLowerCase() === owner.toLowerCase(),
      );
      if (held.length === 0) return [];

      const reads = await client.multicall({
        allowFailure: false,
        contracts: held.flatMap((id) => [
          { address: nft, abi: shadeNftAbi, functionName: "tierOf", args: [id] } as const,
          { address: nft, abi: shadeNftAbi, functionName: "accountOf", args: [id] } as const,
          { address: pool, abi: harvestPoolAbi, functionName: "pending", args: [id] } as const,
          { address: pool, abi: harvestPoolAbi, functionName: "harvestsSince", args: [id] } as const,
        ]),
      });
      const accounts = held.map((_, i) => reads[i * 4 + 1] as `0x${string}`);
      const balances = await client.multicall({
        allowFailure: false,
        contracts: accounts.map(
          (a) =>
            ({ address: activeChain.contracts.multicall3.address, abi: multicall3Abi, functionName: "getEthBalance", args: [a] }) as const,
        ),
      });
      return held
        .map((id, i) => {
          const balance = balances[i] as bigint;
          const pending = reads[i * 4 + 2] as bigint;
          return {
            id,
            tier: Number(reads[i * 4]),
            account: accounts[i],
            balance,
            pending,
            value: balance + pending,
            harvests: Number(reads[i * 4 + 3]),
          };
        })
        .sort((a, b) => (a.id < b.id ? 1 : -1));
    },
  });
}

export type UnrevealedCommit = {
  id: bigint;
  count: number;
  maxTier: number;
  target: bigint;
  fromBlock: bigint;
  status: CommitStatus;
};

/**
 * Commits by `user` that are not revealed yet. `Committed` logs (user is indexed) are scanned
 * incrementally from the deploy block, then one multicall reads which are still unrevealed.
 */
export function useUnrevealedCommits(user: `0x${string}` | undefined) {
  const { urn } = useAddresses();
  const client = usePublicClient();
  const start = useStartBlock();
  return useQuery({
    queryKey: ["unrevealed", urn, user, start.toString()],
    enabled: !!user && !!client,
    refetchInterval: 6_000,
    queryFn: async (): Promise<UnrevealedCommit[]> => {
      if (!user || !client) return [];
      const latest = await client.getBlockNumber();
      type Row = { id: bigint; count: number; maxTier: number; target: bigint; block: bigint };
      const key = `committed-by:${client.chain.id}:${urn.toLowerCase()}:${user.toLowerCase()}:${start}`;
      const cursor = await advanceCursor(getCursor<Row>(key), start, latest, async (fromBlock, toBlock) => {
        const logs = await client.getContractEvents({
          address: urn,
          abi: summoningUrnAbi,
          eventName: "Committed",
          args: { user },
          fromBlock,
          toBlock,
          strict: true,
        });
        return logs.map((l) => ({ id: l.args.id, count: l.args.count, maxTier: l.args.maxTier, target: l.args.target, block: l.blockNumber }));
      });
      setCursor(key, cursor);
      if (cursor.items.length === 0) return [];

      const [rows, arbBlock] = await Promise.all([
        client.multicall({
          allowFailure: false,
          contracts: cursor.items.map((c) => ({ address: urn, abi: summoningUrnAbi, functionName: "commits", args: [c.id] }) as const),
        }),
        client.readContract({ address: ARBSYS_ADDRESS, abi: arbSysAbi, functionName: "arbBlockNumber" }).catch(() => null),
      ]);
      return cursor.items
        .map((c, i) => ({
          id: c.id,
          count: c.count,
          maxTier: c.maxTier,
          target: c.target,
          fromBlock: c.block,
          status: commitStatus(rows[i][5], c.target, arbBlock),
        }))
        .filter((c) => c.status !== "revealed")
        .sort((a, b) => (a.id < b.id ? -1 : 1));
    },
  });
}

export type RecentSummon = { id: bigint; tokenIds: bigint[]; tiers: number[]; block: bigint };

export const RECENT_SUMMONS = 8;

/**
 * The latest revealed summons across all users, from `Revealed` logs. The first load walks
 * backward until it has RECENT_SUMMONS events; later polls only read new blocks. The ticker
 * and the Summon page share this query.
 */
export function useRecentSummons() {
  const { urn } = useAddresses();
  const client = usePublicClient();
  const start = useStartBlock();
  return useQuery({
    queryKey: ["recent-summons", urn, start.toString()],
    enabled: !!client,
    refetchInterval: 12_000,
    queryFn: async (): Promise<RecentSummon[]> => {
      const c = client!;
      const latest = await c.getBlockNumber();
      const key = `revealed:${c.chain.id}:${urn.toLowerCase()}:${start}`;
      const cursor = await advanceRecent<RecentSummon>(getCursor(key), start, latest, RECENT_SUMMONS, async (fromBlock, toBlock) => {
        const logs = await c.getContractEvents({ address: urn, abi: summoningUrnAbi, eventName: "Revealed", fromBlock, toBlock, strict: true });
        return logs.map((l) => ({
          id: l.args.id,
          tokenIds: [...l.args.tokenIds],
          tiers: l.args.tiers.map((t) => Number(t)),
          block: l.blockNumber,
        }));
      });
      setCursor(key, cursor);
      return [...cursor.items].reverse();
    },
  });
}

export type TxStatus = "idle" | "simulating" | "signing" | "confirming" | "success" | "error";

type WriteParams<abi extends Abi, fn extends ContractFunctionName<abi, "nonpayable" | "payable">> = {
  address: `0x${string}`;
  abi: abi;
  functionName: fn;
  args?: ContractFunctionArgs<abi, "nonpayable" | "payable", fn>;
  value?: bigint;
};

/**
 * Simulate, send and confirm one contract write. Simulation runs first so reverts surface as
 * friendly messages (TooSoon, NothingToHarvest, ...) before the wallet prompts.
 */
export function useContractTx() {
  const config = useConfig();
  const queryClient = useQueryClient();
  const { address } = useAccount();
  const [status, setStatus] = useState<TxStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [hash, setHash] = useState<`0x${string}` | null>(null);

  const run = useCallback(
    async <abi extends Abi, fn extends ContractFunctionName<abi, "nonpayable" | "payable">>(
      params: WriteParams<abi, fn>,
      opts?: { onHash?: (hash: `0x${string}`) => void },
    ): Promise<TransactionReceipt | null> => {
      setError(null);
      setHash(null);
      try {
        setStatus("simulating");
        // The generic wagmi action types are too deep for this wrapper; params are checked above.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const sim = await simulateContract(config, { ...(params as any), account: address, chainId: activeChain.id });
        setStatus("signing");
        const h = await writeContract(config, sim.request);
        setHash(h);
        opts?.onHash?.(h);
        setStatus("confirming");
        const receipt = await waitForTransactionReceipt(config, { hash: h, chainId: activeChain.id });
        if (receipt.status !== "success") throw new Error("The transaction reverted.");
        setStatus("success");
        await queryClient.invalidateQueries();
        return receipt;
      } catch (e) {
        setError(friendlyError(e));
        setStatus("error");
        return null;
      }
    },
    [config, address, queryClient],
  );

  const reset = useCallback(() => {
    setStatus("idle");
    setError(null);
    setHash(null);
  }, []);

  return { run, status, error, hash, reset, busy: status === "simulating" || status === "signing" || status === "confirming" };
}

export const txLabel = (s: TxStatus): string | null =>
  s === "simulating" ? "Checking…" : s === "signing" ? "Confirm in wallet…" : s === "confirming" ? "Confirming…" : null;
