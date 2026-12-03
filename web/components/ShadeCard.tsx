"use client";
import { formatHype } from "@/lib/format";
import { tierInfo } from "@/lib/tiers";
import { Hype, TierTag } from "./ui";

export type ShadeCardData = {
  id: bigint;
  tier: number;
  balance?: bigint;
  pending?: bigint;
  value?: bigint;
  harvests?: number;
};

const pfpFile = (id: bigint) => `shade-${id.toString().padStart(4, "0")}.png`;
export const shadeNumber = (id: bigint | string) => `#${id.toString().padStart(4, "0")}`;

/** The frameless 1024 px avatar of a Shade, saved as shade-0003.png. A text action. */
export function DownloadPfp({ id, className = "" }: { id: bigint; className?: string }) {
  return (
    <a href={`/api/pfp/${id}`} download={pfpFile(id)} className={`link-action ${className}`}>
      <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.3">
        <path d="M6 1.5v6.5M3 5.5 6 8.5l3-3M1.5 10.5h9" />
      </svg>
      PFP
      <span className="sr-only"> of Shade {shadeNumber(id)}, download</span>
    </a>
  );
}

/** The dynamic card image (the NFT itself) for a minted Shade, in a hairline frame. */
export function ShadeCardImage({ id, tier, version, className = "", priority = false }: {
  id: bigint;
  tier: number;
  version?: string;
  className?: string;
  priority?: boolean;
}) {
  const t = tierInfo(tier);
  return (
    <div className={`overflow-hidden rounded-md border border-line bg-surface ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/card/${id}${version ? `?v=${version}` : ""}`}
        alt={`Shade #${id}, ${t.name}`}
        width={1000}
        height={1000}
        loading={priority ? "eager" : "lazy"}
        className="block aspect-square h-auto w-full"
      />
    </div>
  );
}

/** The square art of a minted Shade (its PFP), for tiles and table thumbnails. */
export function ShadeThumb({ id, tier, className = "" }: { id: bigint | string; tier: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/api/pfp/${id}`}
      alt={`Shade #${id}, ${tierInfo(tier).name}`}
      width={1024}
      height={1024}
      loading="lazy"
      className={`block aspect-square h-auto bg-surface ${className}`}
    />
  );
}

/** A square art tile with a mono metadata row and text actions (My Shades grid). */
export function ShadeCard({
  shade,
  selected,
  onToggle,
  onAscend,
  disabled,
}: {
  shade: ShadeCardData;
  selected?: boolean;
  onToggle?: () => void;
  onAscend?: () => void;
  disabled?: boolean;
}) {
  const pending = shade.pending ?? 0n;
  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-lg border bg-surface transition-colors ${
        selected ? "border-accent/70" : "border-line hover:border-line-strong"
      }`}
      aria-label={`Shade ${shadeNumber(shade.id)}`}
    >
      <div className="relative">
        <ShadeThumb id={shade.id} tier={shade.tier} className="w-full" />
        {onToggle && (
          <label className="absolute left-2 top-2 flex cursor-pointer items-center rounded bg-canvas/80 p-1.5 backdrop-blur">
            <input
              type="checkbox"
              checked={!!selected}
              onChange={onToggle}
              disabled={disabled}
              className="h-3.5 w-3.5 accent-[#7FE7F2]"
            />
            <span className="sr-only">Select Shade {shadeNumber(shade.id)}</span>
          </label>
        )}
      </div>
      <div className="flex flex-col gap-3 border-t border-line p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[13px] text-fg">{shadeNumber(shade.id)}</span>
          <TierTag tier={shade.tier} />
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 font-mono text-[12px]">
          <dt className="text-fg-faint">value</dt>
          <dd className="text-right text-fg">
            <Hype wei={shade.value} unit={false} />
          </dd>
          <dt className="text-fg-faint">pending</dt>
          <dd className={`text-right ${pending > 0n ? "text-up" : "text-fg-muted"}`}>
            {pending > 0n ? "+" : ""}
            {formatHype(pending, 4, true)}
          </dd>
          <dt className="text-fg-faint">harvested</dt>
          <dd className="text-right text-fg-muted">{shade.harvests ?? 0}×</dd>
        </dl>
        <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
          <DownloadPfp id={shade.id} />
          <a href={`/api/card/${shade.id}`} target="_blank" rel="noopener noreferrer" className="link-action">
            card ↗
          </a>
          {onAscend && (
            <button type="button" className="link-action" onClick={onAscend} disabled={disabled}>
              Ascend
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
