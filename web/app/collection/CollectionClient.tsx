"use client";
import { ShadeCardImage } from "@/components/ShadeCard";
import { Hype, Meter, Notice, Panel, Stat } from "@/components/ui";
import { percent, shortAddress } from "@/lib/format";
import { tierInfo, TIERS } from "@/lib/tiers";
import { useStats } from "@/lib/use-stats";

export function CollectionClient() {
  const { data: s, isError, isLoading } = useStats();
  if (isError) return <Notice tone="error">Could not read collection stats. Try again in a minute.</Notice>;
  if (isLoading || !s) return <div className="h-96 animate-pulse bg-night-900/40" aria-busy="true" />;
  if (!s.launched) return <Notice>The contracts are not live yet.</Notice>;

  const w = (v: string) => BigInt(v);
  const reserve = w(s.reserve);
  const live = s.liveShades;

  return (
    <div className="flex flex-col gap-8">
      <Panel className="grid grid-cols-2 gap-6 p-5 sm:p-8 md:grid-cols-4">
        <Stat label="Total minted" hint={`${live} living · ${Number(s.totalMinted) - live} ascended`}>
          <span className="tabular">{s.totalMinted}</span>
        </Stat>
        <Stat label="HYPE locked in Shades" hint="Sum of every living Shade wallet">
          <span className="text-aether">
            <Hype wei={w(s.locked)} decimals={2} />
          </span>
        </Stat>
        <Stat label="Pending rewards" hint="Harvested, not yet settled">
          <Hype wei={w(s.pendingTotal)} decimals={2} />
        </Stat>
        <Stat label="Harvest pool" hint={`${s.harvestCount} harvests so far`}>
          <Hype wei={w(s.poolUndistributed)} decimals={2} />
        </Stat>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel className="flex flex-col gap-5 p-5 sm:p-8">
          <h2 className="text-xl font-bold">Reserve</h2>
          <p className="text-sm text-mist-muted">
            85% of every summon. Escrow is set aside for summons not yet revealed; the free part decides which tiers
            are available. Nobody can withdraw it.
          </p>
          <div className="grid grid-cols-3 gap-4">
            <Stat small label="Total">
              <Hype wei={reserve} decimals={2} />
            </Stat>
            <Stat small label="Escrow">
              <Hype wei={w(s.escrowed)} decimals={2} />
            </Stat>
            <Stat small label="Free">
              <Hype wei={w(s.freeReserve)} decimals={2} />
            </Stat>
          </div>
          <div
            className="flex h-3 w-full overflow-hidden px-corners [--step:3px]"
            role="img"
            aria-label={`Escrow ${percent(w(s.escrowed), reserve).toFixed(0)}% of the Reserve`}
          >
            <span className="bg-obol" style={{ width: `${percent(w(s.escrowed), reserve)}%` }} />
            <span className="flex-1 bg-ghost/70" />
          </div>
          <div className="flex gap-4 text-xs text-mist-faint">
            <span><span className="mr-1 inline-block h-2 w-2 bg-obol" />Escrow</span>
            <span><span className="mr-1 inline-block h-2 w-2 bg-ghost/70" />Free</span>
          </div>
        </Panel>

        <Panel className="flex flex-col gap-5 p-5 sm:p-8">
          <h2 className="text-xl font-bold">Wave</h2>
          <div className="flex items-baseline justify-between">
            <span className="label-pixel">{s.waveCap <= 333 ? "Genesis" : "Current wave"}</span>
            <span className="tabular text-mist">
              {s.reserved} / {s.waveCap}
            </span>
          </div>
          <Meter value={percent(Number(s.reserved), s.waveCap)} label="Wave progress" />
          <p className="text-sm text-mist-muted">
            {s.closed ? "The sale is closed." : s.paused ? "Summoning is paused." : `Up to ${s.maxPerTx} Shades per summon.`}
          </p>
          <h3 className="mt-2 font-display text-sm font-semibold uppercase tracking-widest text-mist-muted">Living Shades by tier</h3>
          <ul className="flex flex-col gap-2">
            {TIERS.map((t) => (
              <li key={t.id} className="grid grid-cols-[90px_1fr_40px] items-center gap-3 text-sm">
                <span className="font-display font-semibold" style={{ color: t.color }}>
                  {t.name}
                </span>
                <span className="h-2 bg-night-950" aria-hidden>
                  <span className="block h-full" style={{ width: `${percent(s.tierCounts[t.id] ?? 0, Math.max(1, live))}%`, background: t.color }} />
                </span>
                <span className="tabular text-right text-mist-muted">{s.tierCounts[t.id] ?? 0}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel className="p-5 sm:p-8">
        <h2 className="text-xl font-bold">Leaderboard</h2>
        <p className="mt-1 text-xs text-mist-faint">Living Shades by value (wallet + pending). Updated every minute.</p>
        {s.leaderboard.length === 0 ? (
          <p className="mt-4 text-sm text-mist-muted">No Shades summoned yet.</p>
        ) : (
          <ol className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {s.leaderboard.map((e, i) => {
              const t = tierInfo(e.tier);
              return (
                <li key={e.id} className="flex items-center gap-3 lg:flex-col lg:items-stretch">
                  <span className="w-8 shrink-0 font-display text-lg font-bold text-mist-faint lg:hidden">{i + 1}</span>
                  <ShadeCardImage id={BigInt(e.id)} tier={e.tier} className="w-20 shrink-0 lg:w-full" />
                  <div className="min-w-0 text-sm">
                    <p className="font-display font-semibold">
                      <span className="hidden text-mist-faint lg:inline">{i + 1}. </span>#{e.id}{" "}
                      <span className="label-pixel" style={{ color: t.color }}>
                        {t.name}
                      </span>
                    </p>
                    <p className="text-mist">
                      <Hype wei={BigInt(e.value)} />
                    </p>
                    <p className="truncate font-mono text-xs text-mist-faint">{shortAddress(e.owner)}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Panel>
    </div>
  );
}
