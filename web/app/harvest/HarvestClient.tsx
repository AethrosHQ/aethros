"use client";
import { useQuery } from "@tanstack/react-query";
import { usePublicClient, useSwitchChain } from "wagmi";
import { Hype, Notice, Panel, Skeleton, Stat } from "@/components/ui";
import { harvestPoolAbi } from "@/lib/abi";
import { activeChain } from "@/lib/chain";
import { useAddresses } from "@/lib/deployment-context";
import { formatCountdown, formatHype, shortAddress } from "@/lib/format";
import { bountyPreview, HARVEST_INTERVAL, harvestTiming } from "@/lib/harvest";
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
  if (!state) return <Skeleton className="h-80" />;

  const timing = chainNow === null ? null : harvestTiming(state.lastHarvest, chainNow);
  const bounty = bountyPreview(state.undistributed);
  const noShades = state.totalWeight === 0n;
  const empty = state.undistributed === 0n;

  let blocked: string | null = null;
  if (state.paused) blocked = "Harvesting is paused right now.";
  else if (noShades) blocked = "No living Shades yet; the pool keeps its HYPE until the first summon is revealed.";
  else if (timing && !timing.ready) blocked = "The next harvest is not open yet.";
  else if (empty) blocked = "Nothing to harvest: the pool has no undistributed HYPE yet.";

  // Share of the 24 h interval already elapsed, for the thin progress line under the countdown.
  const elapsed = timing === null ? 0 : timing.ready ? 100 : Math.max(0, Math.min(100, 100 - (timing.remaining / HARVEST_INTERVAL) * 100));
  const lastLabel =
    state.lastHarvest === 0n
      ? "The pool has never been harvested."
      : `Last harvest ${new Date(Number(state.lastHarvest) * 1000).toLocaleString()} · ${state.harvestCount.toString()} so far`;

  return (
    <div className="flex flex-col gap-10">
      <div className="grid items-stretch gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <Panel className="flex flex-col justify-between gap-10 p-6 sm:p-8">
          <div className="flex items-center justify-between gap-4">
            <span className="label">{timing?.ready ? "Harvest is open" : "Next harvest in"}</span>
            <span className="font-mono text-[11.5px] text-fg-faint">interval 24 h · chain time</span>
          </div>
          <p
            className={`font-mono text-[52px] font-light leading-none tracking-[-0.04em] tabular-nums sm:text-[88px] ${
              timing?.ready ? "text-up" : "text-fg"
            }`}
            aria-live="off"
          >
            {timing === null ? "--:--:--" : timing.ready ? "Open" : formatCountdown(timing.remaining)}
          </p>
          <div className="flex flex-col gap-3">
            <div className="relative h-[3px] w-full overflow-hidden rounded-full bg-line" aria-hidden>
              <span className={`absolute inset-y-0 left-0 rounded-full ${timing?.ready ? "bg-up" : "bg-accent"}`} style={{ width: `${elapsed}%` }} />
            </div>
            <p className="font-mono text-[11.5px] text-fg-faint">{lastLabel}</p>
          </div>
        </Panel>

        <Panel className="flex flex-col">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5 sm:px-6">
            <span className="text-[15px] font-medium">Harvest</span>
            <span className="font-mono text-[11.5px] text-fg-faint">anyone can call</span>
          </div>
          <div className="flex flex-1 flex-col gap-5 p-5 sm:p-6">
            <dl className="grid grid-cols-2 gap-6">
              <Stat label="Pool, undistributed">
                <Hype wei={state.undistributed} />
              </Stat>
              <Stat label="Your bounty" hint="1% of the pool, capped at 0.1 HYPE">
                <Hype wei={bounty} />
              </Stat>
              <Stat small label="Harvests">
                {state.harvestCount.toString()}
              </Stat>
              <Stat small label="Total weight" hint="sum of living Shade weights">
                {state.totalWeight.toString()}
              </Stat>
            </dl>
            <div className="mt-auto flex flex-col gap-3">
              {wallet.connected && !wallet.rightChain ? (
                <button type="button" className="btn-secondary btn-lg w-full" onClick={() => switchChain({ chainId: activeChain.id })}>
                  Switch to Elysium
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-primary btn-lg w-full"
                  disabled={!wallet.connected || !!blocked || tx.busy}
                  onClick={() => tx.run({ address: pool, abi: harvestPoolAbi, functionName: "harvest" })}
                >
                  {txLabel(tx.status) ?? (bounty > 0n && !blocked ? `Harvest · earn ◈ ${formatHype(bounty, 4)}` : "Harvest")}
                </button>
              )}
              {!wallet.connected && <Notice>Connect a wallet to harvest.</Notice>}
              {wallet.connected && blocked && <Notice>{blocked}</Notice>}
              {tx.error && <Notice tone="error">{tx.error}</Notice>}
              {tx.status === "success" && <Notice tone="success">Harvested. Rewards are now pending on every Shade.</Notice>}
            </div>
          </div>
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
    <section>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[17px] font-medium tracking-tight">Recent harvests</h2>
        <span className="font-mono text-[11.5px] text-fg-faint">distributed amounts are net of the caller&rsquo;s bounty</span>
      </div>
      <Panel className="overflow-x-auto px-5 py-1 sm:px-6">
        {isError && <p className="py-5 text-sm text-fg-muted">Could not load harvest history.</p>}
        {isLoading && <p className="py-5 font-mono text-xs text-fg-faint">Reading the chain…</p>}
        {data && data.length === 0 && <p className="py-5 text-sm text-fg-muted">No harvests yet.</p>}
        {data && data.length > 0 && (
          <table className="table-data min-w-[520px]">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col" className="!text-right">Distributed</th>
                <th scope="col" className="!text-right">Bounty</th>
                <th scope="col" className="!text-right">Caller</th>
              </tr>
            </thead>
            <tbody>
              {data.map((h) => (
                <tr key={h.key}>
                  <td className="font-mono text-[12.5px] text-fg-muted">{new Date(h.time * 1000).toLocaleString()}</td>
                  <td className="num text-fg">
                    <Hype wei={h.amount} />
                  </td>
                  <td className="num text-fg-muted">
                    <Hype wei={h.bounty} unit={false} />
                  </td>
                  <td className="num text-xs text-fg-muted">{shortAddress(h.caller)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </section>
  );
}
