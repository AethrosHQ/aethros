"use client";
import { useQuery } from "@tanstack/react-query";
import { usePublicClient, useSwitchChain } from "wagmi";
import { Motes } from "@/components/Motes";
import { Hype, Notice, Panel, Stat } from "@/components/ui";
import { harvestPoolAbi } from "@/lib/abi";
import { activeChain } from "@/lib/chain";
import { useAddresses } from "@/lib/deployment-context";
import { formatCountdown, shortAddress } from "@/lib/format";
import { bountyPreview, harvestTiming } from "@/lib/harvest";
import { getCursor, setCursor, txLabel, useChainNow, useContractTx, usePoolState, useStartBlock, useWalletState } from "@/lib/hooks";
import { advanceRecent } from "@/lib/logs";

const RECENT = 8;

export function HarvestClient() {
  const { pool } = useAddresses();
  const wallet = useWalletState();
  const { state, isError } = usePoolState();
  const chainNow = useChainNow();
  const tx = useContractTx();
  const { switchChain } = useSwitchChain();

  if (isError) return <Notice tone="error">Could not reach Elysium. Check your connection and refresh.</Notice>;
  if (!state) return <div className="h-80 animate-pulse bg-night-900/40" aria-busy="true" />;

  const timing = chainNow === null ? null : harvestTiming(state.lastHarvest, chainNow);
  const bounty = bountyPreview(state.undistributed);
  const noShades = state.totalWeight === 0n;
  const empty = state.undistributed === 0n;

  let blocked: string | null = null;
  if (state.paused) blocked = "Harvesting is paused right now.";
  else if (noShades) blocked = "No living Shades yet; the pool keeps its HYPE until the first summon is revealed.";
  else if (timing && !timing.ready) blocked = "The next harvest is not open yet.";
  else if (empty) blocked = "Nothing to harvest: the pool has no undistributed HYPE yet.";

  return (
    <div className="flex flex-col gap-8">
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Panel className="relative flex flex-col items-center justify-center gap-4 overflow-hidden px-6 py-12 text-center">
          <Motes count={timing?.ready ? 24 : 10} />
          <span className="label-pixel relative">{timing?.ready ? "The fields are ripe" : "Next harvest in"}</span>
          <p
            className={`relative font-display text-5xl font-black tabular sm:text-7xl ${timing?.ready ? "text-aether" : "text-mist"}`}
            aria-live="off"
          >
            {timing === null ? "—" : timing.ready ? "Ready" : formatCountdown(timing.remaining)}
          </p>
          <p className="relative text-sm text-mist-faint">
            {state.lastHarvest === 0n
              ? "The pool has never been harvested."
              : `Last harvest ${new Date(Number(state.lastHarvest) * 1000).toLocaleString()} · ${state.harvestCount.toString()} so far`}
          </p>
        </Panel>

        <Panel className="flex flex-col gap-6 p-6 sm:p-8">
          <Stat label="Pool, undistributed">
            <Hype wei={state.undistributed} />
          </Stat>
          <Stat label="Your bounty if you harvest" hint="1% of the pool, capped at 0.1 HYPE">
            <span className="text-gold">
              <Hype wei={bounty} />
            </span>
          </Stat>
          {wallet.connected && !wallet.rightChain ? (
            <button type="button" className="btn-ghost" onClick={() => switchChain({ chainId: activeChain.id })}>
              Switch to Elysium
            </button>
          ) : (
            <button
              type="button"
              className="btn-obol !py-4"
              disabled={!wallet.connected || !!blocked || tx.busy}
              onClick={() => tx.run({ address: pool, abi: harvestPoolAbi, functionName: "harvest" })}
            >
              {txLabel(tx.status) ?? "Harvest"}
            </button>
          )}
          {!wallet.connected && <Notice>Connect a wallet to harvest.</Notice>}
          {wallet.connected && blocked && <Notice>{blocked}</Notice>}
          {tx.error && <Notice tone="error">{tx.error}</Notice>}
          {tx.status === "success" && <Notice tone="success">Harvested. Rewards are now pending on every Shade.</Notice>}
        </Panel>
      </div>

      <RecentHarvests pool={pool} />
    </div>
  );
}

type HarvestRow = { key: string; time: number; amount: bigint; bounty: bigint; caller: `0x${string}` };

function RecentHarvests({ pool }: { pool: `0x${string}` }) {
  const client = usePublicClient();
  const start = useStartBlock();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["harvests", pool, start.toString()],
    enabled: !!client,
    refetchInterval: 30_000,
    queryFn: async () => {
      const c = client!;
      const latest = await c.getBlockNumber();
      const event = harvestPoolAbi.find((x) => x.type === "event" && x.name === "Harvested")!;
      // First load walks backward until it has RECENT events; later polls only read new blocks.
      const key = `harvested:${c.chain.id}:${pool.toLowerCase()}:${start}`;
      const cursor = await advanceRecent<HarvestRow>(getCursor(key), start, latest, RECENT, async (fromBlock, toBlock) => {
        const logs = await c.getLogs({ address: pool, event, fromBlock, toBlock, strict: true });
        const blocks = await Promise.all(logs.map((l) => c.getBlock({ blockNumber: l.blockNumber })));
        return logs.map((l, i) => ({
          key: `${l.transactionHash}-${l.logIndex}`,
          time: Number(blocks[i].timestamp),
          amount: l.args.amount,
          bounty: l.args.bounty,
          caller: l.args.caller,
        }));
      });
      setCursor(key, cursor);
      return [...cursor.items].reverse();
    },
  });

  return (
    <Panel className="p-5 sm:p-8">
      <h2 className="text-xl font-bold">Recent harvests</h2>
      <p className="mt-1 text-xs text-mist-faint">Distributed amounts are net of the caller&rsquo;s bounty.</p>
      {isError && <Notice tone="error">Could not load harvest history.</Notice>}
      {isLoading && <p className="mt-4 text-sm text-mist-faint">Reading the chain…</p>}
      {data && data.length === 0 && <p className="mt-4 text-sm text-mist-muted">No harvests yet.</p>}
      {data && data.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="label-pixel text-left">
                <th scope="col" className="py-2 font-normal">When</th>
                <th scope="col" className="py-2 text-right font-normal">Distributed</th>
                <th scope="col" className="py-2 text-right font-normal">Bounty</th>
                <th scope="col" className="py-2 text-right font-normal">Caller</th>
              </tr>
            </thead>
            <tbody>
              {data.map((h) => (
                <tr key={h.key} className="border-t border-night-line/70">
                  <td className="py-2.5 text-mist-muted">{new Date(h.time * 1000).toLocaleString()}</td>
                  <td className="py-2.5 text-right text-mist">
                    <Hype wei={h.amount} />
                  </td>
                  <td className="py-2.5 text-right text-mist-muted">
                    <Hype wei={h.bounty} />
                  </td>
                  <td className="py-2.5 text-right font-mono text-xs text-mist-muted">{shortAddress(h.caller)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
