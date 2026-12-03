"use client";
import { formatHype } from "@/lib/format";
import { tierInfo } from "@/lib/tiers";
import { Hype } from "./ui";

export type ShadeCardData = {
  id: bigint;
  tier: number;
  balance?: bigint;
  pending?: bigint;
  value?: bigint;
  harvests?: number;
};

/** The frameless 1024 px avatar of a Shade, saved as shade-0003.png. */
export function DownloadPfp({ id, className = "" }: { id: bigint; className?: string }) {
  const file = `shade-${id.toString().padStart(4, "0")}.png`;
  return (
    <a href={`/api/pfp/${id}`} download={file} className={`btn-ghost !px-3 !py-2 !text-[11px] ${className}`}>
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M6 1.5v6.5M3 5.5 6 8.5l3-3M1.5 10.5h9" />
      </svg>
      Download PFP
    </a>
  );
}

/** The dynamic card image for a minted Shade, with its tier aura. */
export function ShadeCardImage({ id, tier, version, className = "", priority = false }: {
  id: bigint;
  tier: number;
  version?: string;
  className?: string;
  priority?: boolean;
}) {
  const t = tierInfo(tier);
  return (
    <div className={`aura aura-${tier} ${tier >= 3 ? "aura-pulse" : ""} ${className}`}>
      {tier >= 2 && <span className={`rays rays-${tier}`} aria-hidden />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/card/${id}${version ? `?v=${version}` : ""}`}
        alt={`Shade #${id}, ${t.name}`}
        width={1000}
        height={1000}
        loading={priority ? "eager" : "lazy"}
        className="block aspect-square h-auto w-full rounded-[6px] shadow-[0_20px_60px_rgba(0,0,0,0.6)]"
      />
    </div>
  );
}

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
  const t = tierInfo(shade.tier);
  const pending = shade.pending ?? 0n;
  return (
    <article
      className={`group flex flex-col gap-3 transition ${selected ? "-translate-y-1" : ""}`}
      aria-label={`Shade #${shade.id}`}
    >
      <ShadeCardImage id={shade.id} tier={shade.tier} version={shade.value !== undefined ? formatHype(shade.value) : undefined} />
      <div
        className="panel flex flex-col gap-3 p-4"
        style={selected ? { boxShadow: `inset 0 0 0 1px ${t.color}` } : undefined}
      >
        <span className="panel-edge" aria-hidden />
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-display text-lg font-bold">#{shade.id.toString()}</span>
          <span className="label-caps" style={{ color: t.color }}>
            {t.name}
          </span>
        </div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
          <dt className="text-mist-faint">Value</dt>
          <dd className="text-right font-semibold text-mist">
            <Hype wei={shade.value} />
          </dd>
          <dt className="text-mist-faint">Wallet</dt>
          <dd className="text-right text-mist-muted">
            <Hype wei={shade.balance} />
          </dd>
          <dt className="text-mist-faint">Pending</dt>
          <dd className={`text-right ${pending > 0n ? "text-ghost" : "text-mist-muted"}`}>
            <Hype wei={shade.pending} />
          </dd>
          <dt className="text-mist-faint">Harvests</dt>
          <dd className="text-right text-mist-muted tabular">{shade.harvests ?? 0}</dd>
        </dl>
        <DownloadPfp id={shade.id} className="w-full" />
        {(onToggle || onAscend) && (
          <div className="flex items-center justify-between gap-2 border-t border-night-line pt-3">
            {onToggle && (
              <label className="flex cursor-pointer items-center gap-2 text-sm text-mist-muted">
                <input
                  type="checkbox"
                  checked={!!selected}
                  onChange={onToggle}
                  disabled={disabled}
                  className="h-4 w-4 accent-[#5eead4]"
                />
                Select
              </label>
            )}
            {onAscend && (
              <button type="button" className="btn-ghost !px-3 !py-2 !text-[11px]" onClick={onAscend} disabled={disabled}>
                Ascend
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
