"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { activeChain } from "@/lib/chain";
import { useDeployment } from "@/lib/deployment-context";
import { formatCountdown, formatHype } from "@/lib/format";
import { harvestTiming } from "@/lib/harvest";
import { useChainNow, useRecentSummons } from "@/lib/hooks";
import { GENESIS_WAVE, MAX_SUPPLY } from "@/lib/protocol";
import { tierInfo } from "@/lib/tiers";
import { useStats } from "@/lib/use-stats";
import { Marquee } from "./motion/Marquee";
import { Odometer } from "./motion/Odometer";
import { StatusDot, TierDot } from "./ui";

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="flex shrink-0 items-center gap-2 border-r border-line px-4">
      <span className="text-fg-faint">{label}</span>
      <span className="text-fg">{children}</span>
    </li>
  );
}

function Strip({ status, children }: { status: ReactNode; children: ReactNode }) {
  return (
    <div className="border-b border-line bg-canvas">
      <div className="mx-auto flex h-9 max-w-page items-center gap-4 px-4 font-mono text-[11.5px] sm:px-6">
        <span className="flex shrink-0 items-center gap-2 pr-1 text-fg-muted">{status}</span>
        <Marquee label="Protocol status">{children}</Marquee>
      </div>
    </div>
  );
}

const hype = (v: string | bigint) => (
  <>
    <span className="text-fg-faint">◈ </span>
    <Odometer value={formatHype(BigInt(v), 2, true)} />
  </>
);

/** Montra-style live strip under the nav: supply, Reserve, escrow, pool, next harvest, last summon. */
export function Ticker() {
  const deployed = useDeployment();
  if (!deployed) {
    return (
      <Strip
        status={
          <>
            <StatusDot tone="idle" />
            Pre-launch
          </>
        }
      >
        <Item label="Genesis wave">{GENESIS_WAVE} · opening soon</Item>
        <Item label="Contracts">not deployed</Item>
        <Item label="Chain">
          {activeChain.name} · {activeChain.id}
        </Item>
        <Item label="Randomness">ArbSys block hash</Item>
        <Item label="Supply cap">{MAX_SUPPLY.toLocaleString("en-US")}</Item>
        <Item label="Points">Season 1</Item>
      </Strip>
    );
  }
  return <LiveTicker />;
}

function LiveTicker() {
  const { data: s, isError } = useStats();
  const { data: recent } = useRecentSummons();
  const chainNow = useChainNow();
  const live = s && s.launched ? s : null;
  const timing = live && chainNow !== null ? harvestTiming(BigInt(live.lastHarvest), chainNow) : null;
  const last = recent?.[0];
  const best = last ? last.tiers.reduce((m, t) => Math.max(m, t), 0) : null;
  const dash = isError ? "n/a" : "—";
  // Pulse the tier dot once when a new summon lands.
  const [pulse, setPulse] = useState(0);
  const prevId = useRef<bigint | null>(null);
  useEffect(() => {
    if (!last) return;
    if (prevId.current !== null && prevId.current !== last.id) setPulse((p) => p + 1);
    prevId.current = last.id;
  }, [last]);
  return (
    <Strip
      status={
        <>
          <StatusDot tone={isError ? "warn" : "live"} />
          {activeChain.name}
        </>
      }
    >
      <Item label="Minted">
        {live ? (
          <>
            <Odometer value={Number(live.totalMinted).toLocaleString("en-US")} />
            <span className="text-fg-faint"> / {MAX_SUPPLY.toLocaleString("en-US")}</span>
          </>
        ) : (
          dash
        )}
      </Item>
      <Item label="Reserve">{live ? hype(live.reserve) : dash}</Item>
      <Item label="Escrow">{live ? hype(live.escrowed) : dash}</Item>
      <Item label="Pool">
        {live ? (
          <>
            {hype(live.poolUndistributed)}
            <span className="text-fg-faint"> undistributed</span>
          </>
        ) : (
          dash
        )}
      </Item>
      <Item label="Next harvest">
        {timing === null ? (
          dash
        ) : timing.ready ? (
          <span className="text-up">open now</span>
        ) : (
          <>
            in <Odometer value={formatCountdown(timing.remaining).slice(0, -3)} />
          </>
        )}
      </Item>
      <Item label="Last summon">
        {last && best !== null ? (
          <span className="inline-flex items-center gap-1.5">
            <TierDot key={pulse} tier={best} className={pulse ? "dot-pulse" : ""} />
            {tierInfo(best).name}
            <span className="text-fg-faint">#{last.id.toString()}</span>
          </span>
        ) : (
          dash
        )}
      </Item>
      <Item label="Points">Season 1</Item>
    </Strip>
  );
}
