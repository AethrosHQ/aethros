"use client";
import { shadeNumber, ShadeThumb } from "@/components/ShadeCard";
import { Figure, FigureHype, Hype, Meter, Notice, Panel, Skeleton, Stat, TierDot, TierTag } from "@/components/ui";
import { percent, shortAddress } from "@/lib/format";
import { TIERS } from "@/lib/tiers";
import { useStats } from "@/lib/use-stats";


export function CollectionClient() {
  const { data: s, isError, isLoading } = useStats();
  if (isError) return <Notice tone="error">Could not read collection stats. Try again in a minute.</Notice>;
  if (isLoading || !s) return <Skeleton className="h-96" />;
  if (!s.launched) return <Notice>The contracts are not live yet.</Notice>;

  const w = (v: string) => BigInt(v);
  const reserve = w(s.reserve);
  const live = s.liveShades;
  const escrowPct = percent(w(s.escrowed), reserve);

  return (
    <div className="flex flex-col gap-10">
      <dl className="cells grid-cols-2 lg:grid-cols-4">
        <Figure label="Total minted" hint={`${live} living · ${Number(s.totalMinted) - live} ascended`}>
          {Number(s.totalMinted).toLocaleString("en-US")}
        </Figure>
        <Figure label="HYPE locked in Shades" hint="sum of every living Shade wallet">
          <FigureHype value={s.locked} />
        </Figure>
        <Figure label="Pending rewards" hint="harvested, not yet settled">
          <FigureHype value={s.pendingTotal} />
        </Figure>
        <Figure label="Harvest pool" hint={`${s.harvestCount} harvests so far`}>
          <FigureHype value={s.poolUndistributed} />
        </Figure>
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel className="flex flex-col gap-6 p-5 sm:p-6">
          <div>
            <h2 className="text-[17px] font-medium tracking-tight">Reserve</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-fg-muted">
              85% of every summon. Escrow is set aside for summons not yet revealed; the free part decides which tiers
              are available. Nobody can withdraw it.
            </p>
          </div>
          <dl className="grid grid-cols-3 gap-4">
            <Stat small label="Total">
              <Hype wei={reserve} decimals={2} unit={false} />
            </Stat>
            <Stat small label="Escrow">
              <Hype wei={w(s.escrowed)} decimals={2} unit={false} />
            </Stat>
            <Stat small label="Free">
              <Hype wei={w(s.freeReserve)} decimals={2} unit={false} />
            </Stat>
          </dl>
          <div className="flex flex-col gap-2.5">
            <div
              className="flex h-[6px] w-full gap-px overflow-hidden rounded-full bg-line"
              role="img"
              aria-label={`Escrow ${escrowPct.toFixed(0)}% of the Reserve`}
            >
              <span className="bg-fg-muted" style={{ width: `${escrowPct}%` }} />
              <span className="flex-1 bg-accent/70" />
            </div>
            <div className="flex gap-5 font-mono text-[11px] text-fg-faint">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-fg-muted" aria-hidden />
                escrow {escrowPct.toFixed(1)}%
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-accent/70" aria-hidden />
                free {(100 - escrowPct).toFixed(1)}%
              </span>
            </div>
          </div>
        </Panel>

        <Panel className="flex flex-col gap-6 p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-[17px] font-medium tracking-tight">{s.waveCap <= 333 ? "Genesis wave" : "Current wave"}</h2>
            <span className="font-mono text-sm tabular-nums text-fg">
              {s.reserved}
              <span className="text-fg-faint"> / {s.waveCap}</span>
            </span>
          </div>
          <div className="flex flex-col gap-2.5">
            <Meter value={percent(Number(s.reserved), s.waveCap)} label="Wave progress" />
            <p className="font-mono text-[11.5px] text-fg-faint">
              {s.closed ? "The sale is closed." : s.paused ? "Summoning is paused." : `Up to ${s.maxPerTx} Shades per summon.`}
            </p>
          </div>
          <div>
            <p className="label mb-3">Living Shades by tier</p>
            <ul className="flex flex-col gap-2.5">
              {TIERS.map((t) => {
                const count = s.tierCounts[t.id] ?? 0;
                const pct = percent(count, Math.max(1, live));
                return (
                  <li key={t.id} className="grid grid-cols-[96px_1fr_72px] items-center gap-3 text-[13px]">
                    <span className="flex items-center gap-2 text-fg">
                      <TierDot tier={t.id} />
                      {t.name}
                    </span>
                    <span className="h-[3px] overflow-hidden rounded-full bg-line" aria-hidden>
                      <span className="block h-full rounded-full bg-fg-muted" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="text-right font-mono tabular-nums text-fg-muted">
                      {count}
                      <span className="ml-1.5 text-fg-faint">{pct.toFixed(0)}%</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </Panel>
      </div>

      <section>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[17px] font-medium tracking-tight">Leaderboard</h2>
          <span className="font-mono text-[11.5px] text-fg-faint">living Shades by value (wallet + pending) · updated every minute</span>
        </div>
        <Panel className="overflow-x-auto px-5 py-1 sm:px-6">
          {s.leaderboard.length === 0 ? (
            <p className="py-5 text-sm text-fg-muted">No Shades summoned yet.</p>
          ) : (
            <table className="table-data min-w-[560px]">
              <caption className="sr-only">Top living Shades by value</caption>
              <thead>
                <tr>
                  <th scope="col" className="w-10">#</th>
                  <th scope="col">Shade</th>
                  <th scope="col">Tier</th>
                  <th scope="col" className="!text-right">Value</th>
                  <th scope="col" className="!text-right">Owner</th>
                </tr>
              </thead>
              <tbody>
                {s.leaderboard.map((e, i) => (
                  <tr key={e.id}>
                    <td className="font-mono text-[12.5px] text-fg-faint">{String(i + 1).padStart(2, "0")}</td>
                    <th scope="row">
                      <a href={`/api/card/${e.id}`} target="_blank" rel="noopener noreferrer" className="group flex items-center gap-3">
                        <ShadeThumb id={e.id} tier={e.tier} className="w-9 rounded border border-line" />
                        <span className="font-mono text-[13px] group-hover:text-accent">{shadeNumber(e.id)}</span>
                      </a>
                    </th>
                    <td>
                      <TierTag tier={e.tier} />
                    </td>
                    <td className="num text-fg">
                      <Hype wei={BigInt(e.value)} />
                    </td>
                    <td className="num text-xs text-fg-muted">{shortAddress(e.owner)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </section>
    </div>
  );
}
