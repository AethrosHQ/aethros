"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { prefersReducedMotion } from "@/lib/motion";
import { tierInfo } from "@/lib/tiers";
import { RevealCinematic } from "./RevealCinematic";
import { DownloadPfp, ShadeCardImage, shadeNumber } from "./ShadeCard";
import { TierTag } from "./ui";

export type RevealedShade = { id: bigint; tier: number };

/**
 * The summon result. With motion on, the reveal first plays as a short cinematic over the page
 * (RevealCinematic); the result underneath then shows each card with its tier, PFP and next steps.
 */
export function UrnReveal({ shades, onClose }: { shades: RevealedShade[]; onClose?: () => void }) {
  const [cinematic, setCinematic] = useState(false);
  useEffect(() => {
    if (!prefersReducedMotion() && shades.length > 0) setCinematic(true);
  }, [shades]);
  const summary = shades.map((s) => `#${s.id} ${tierInfo(s.tier).name}`).join(", ");
  const best = shades.reduce((m, s) => Math.max(m, s.tier), 0);
  const cols =
    shades.length === 1
      ? "grid-cols-1 max-w-[320px]"
      : shades.length === 2
        ? "grid-cols-2 max-w-[640px]"
        : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5";

  return (
    <div className="flex flex-col gap-8" aria-live="polite">
      {cinematic && <RevealCinematic shades={shades} onDone={() => setCinematic(false)} />}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <p className="label">Revealed</p>
          <h2 className="mt-2 text-[26px] tracking-tight">
            {shades.length} Shade{shades.length > 1 ? "s" : ""} summoned
          </h2>
        </div>
        <p className="flex items-center gap-2 font-mono text-xs text-fg-muted">
          best tier <TierTag tier={best} />
        </p>
      </div>
      <p className="sr-only">Summoned: {summary}</p>
      <ul className={`mx-auto grid w-full gap-4 ${cols}`}>
        {shades.map((s, i) => (
          <li key={s.id.toString()} className="flex animate-tile-in flex-col gap-2.5" style={{ animationDelay: `${i * 90}ms` }}>
            <ShadeCardImage id={s.id} tier={s.tier} className="w-full" priority />
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="font-mono text-[13px] text-fg">{shadeNumber(s.id)}</span>
              <TierTag tier={s.tier} />
            </div>
            <DownloadPfp id={s.id} className="self-start px-0.5" />
          </li>
        ))}
      </ul>
      {onClose && (
        <div className="flex flex-wrap gap-3 border-t border-line pt-6">
          <Link href="/shades" className="btn-primary">
            View my Shades
          </Link>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Summon again
          </button>
        </div>
      )}
    </div>
  );
}
