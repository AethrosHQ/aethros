"use client";
import { useDeployment } from "@/lib/deployment-context";
import { formatHype } from "@/lib/format";
import { SAMPLE_SHADES } from "@/lib/samples";
import { multLabel, tierInfo } from "@/lib/tiers";
import { useStats } from "@/lib/use-stats";
import { ShadeArt } from "./ShadeArt";
import { TierDot } from "./ui";

function Caption({ tier, left, right }: { tier: number; left: string; right: string }) {
  return (
    <figcaption className="flex items-center justify-between gap-2 border-t border-line px-2 py-1.5 font-mono text-[9.5px] sm:px-2.5 sm:py-2 sm:text-[10.5px] uppercase tracking-[0.06em] text-fg-muted">
      <span className="flex min-w-0 items-center gap-1.5 truncate">
        <TierDot tier={tier} className="!h-1.5 !w-1.5" />
        {left}
      </span>
      <span className="hidden shrink-0 text-fg-faint sm:inline">{right}</span>
    </figcaption>
  );
}

const tileCls = "overflow-hidden rounded-md border border-line bg-surface animate-tile-in";

/**
 * A 3×2 grid of square Shade tiles. Live, it shows the six most valuable living Shades with their
 * real id and value; before launch (or with fewer than six), curated samples with the tier's payout.
 */
export function HeroTiles() {
  const deployed = useDeployment();
  const { data: s } = useStats();
  const top = deployed && s?.launched && s.leaderboard.length >= 6 ? s.leaderboard.slice(0, 6) : null;

  return (
    <ul className="grid grid-cols-3 gap-2.5 sm:gap-3" aria-label={top ? "Most valuable Shades" : "Sample Shades"}>
      {top
        ? top.map((e, i) => {
            const t = tierInfo(e.tier);
            return (
              <li key={e.id}>
                <figure className={tileCls} style={{ animationDelay: `${i * 60}ms` }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/pfp/${e.id}`}
                    alt={`Shade #${e.id}, ${t.name}`}
                    width={1024}
                    height={1024}
                    className="block aspect-square h-auto w-full"
                  />
                  <Caption
                    tier={e.tier}
                    left={`#${e.id.padStart(4, "0")}`}
                    right={`◈ ${formatHype(BigInt(e.value), 2)}`}
                  />
                </figure>
              </li>
            );
          })
        : SAMPLE_SHADES.map((sample, i) => {
            const t = tierInfo(sample.tier);
            return (
              <li key={sample.seed}>
                <figure className={tileCls} style={{ animationDelay: `${i * 60}ms` }}>
                  <ShadeArt seed={sample.seed} tier={sample.tier} label={`A sample ${t.name} Shade`} className="w-full" />
                  <Caption tier={sample.tier} left={t.name} right={multLabel(t.multBps)} />
                </figure>
              </li>
            );
          })}
    </ul>
  );
}
