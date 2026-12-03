"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { tierInfo } from "@/lib/tiers";
import { Motes } from "./Motes";
import { DownloadPfp, ShadeCardImage } from "./ShadeCard";
import { UrnSprite } from "./UrnSprite";

export type RevealedShade = { id: bigint; tier: number };

type Phase = "shake" | "crack" | "burst" | "shades";

const BURST: Record<number, string> = {
  0: "rgba(169,182,200,0.55)",
  1: "rgba(94,234,212,0.7)",
  2: "rgba(167,139,250,0.75)",
  3: "rgba(246,211,107,0.85)",
  4: "rgba(217,251,255,0.95)",
};

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** The urn shakes, cracks and shatters; the summoned Shades rise with a tier-specific effect. */
export function UrnReveal({ shades, onClose }: { shades: RevealedShade[]; onClose?: () => void }) {
  const [phase, setPhase] = useState<Phase>("shake");
  const best = shades.reduce((m, s) => Math.max(m, s.tier), 0);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setPhase("shades");
      return;
    }
    const timers = [
      setTimeout(() => setPhase("crack"), 1300),
      setTimeout(() => setPhase("burst"), 2400),
      setTimeout(() => setPhase("shades"), 3000),
    ];
    return () => timers.forEach(clearTimeout);
  }, []);

  const summary = shades.map((s) => `#${s.id} ${tierInfo(s.tier).name}`).join(", ");

  return (
    <div className="relative overflow-hidden px-4 py-8 sm:py-12" aria-live="polite">
      <Motes count={phase === "shades" ? 26 : 10} />
      {phase !== "shades" && (
        <div className="relative mx-auto flex h-[340px] max-w-sm items-center justify-center">
          {phase === "burst" ? (
            <>
              <div className="absolute inset-0 flex items-center justify-center">
                <UrnSprite half="left" className="urn-shard-left absolute h-60 w-auto -translate-x-[25%]" />
                <UrnSprite half="right" className="urn-shard-right absolute h-60 w-auto translate-x-[25%]" />
              </div>
              <div
                className="urn-flash absolute inset-[-40%] rounded-full"
                style={{ background: `radial-gradient(circle, ${BURST[best]}, transparent 60%)` }}
              />
            </>
          ) : (
            <div className={phase === "shake" ? "urn-shake" : "urn-shake [animation-duration:0.08s]"}>
              <UrnSprite className="h-60 w-auto" cracked={phase === "crack"} glow={phase === "crack"} />
            </div>
          )}
          <p className="sr-only">The Urn is breaking open…</p>
        </div>
      )}

      {phase === "shades" && (
        <div className="relative">
          <p className="sr-only">Summoned: {summary}</p>
          <ul
            className={`mx-auto grid max-w-5xl justify-center gap-6 ${
              shades.length === 1 ? "grid-cols-1 sm:max-w-xs" : shades.length === 2 ? "grid-cols-2 sm:max-w-2xl" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
            }`}
          >
            {shades.map((s, i) => {
              const t = tierInfo(s.tier);
              return (
                <li key={s.id.toString()} className="shade-rise relative flex flex-col items-center gap-3" style={{ animationDelay: `${i * 0.35}s` }}>
                  {s.tier === 4 && (
                    <span
                      aria-hidden
                      className="shade-pillar pointer-events-none absolute -top-[40%] left-1/2 h-[180%] w-24 -translate-x-1/2"
                      style={{ background: "linear-gradient(0deg, rgba(217,251,255,0.9), rgba(127,239,255,0.25) 60%, transparent)", animationDelay: `${i * 0.35}s` }}
                    />
                  )}
                  <ShadeCardImage id={s.id} tier={s.tier} className="w-full" priority />
                  <div className="text-center">
                    <p className="font-mono text-xs uppercase tracking-[0.2em]" style={{ color: t.color, textShadow: s.tier >= 3 ? `0 0 12px ${t.color}` : undefined }}>
                      {t.name}
                    </p>
                    <p className="font-display text-sm text-mist-muted">Shade #{s.id.toString()}</p>
                  </div>
                  <DownloadPfp id={s.id} />
                </li>
              );
            })}
          </ul>
          {onClose && (
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              <Link href="/shades" className="btn-obol">
                View my Shades
              </Link>
              <button type="button" className="btn-ghost" onClick={onClose}>
                Summon again
              </button>
            </div>
          )}
        </div>
      )}
      {phase !== "shades" && (
        <div className="mt-4 text-center">
          <button type="button" className="text-xs text-mist-faint underline-offset-4 hover:text-mist hover:underline" onClick={() => setPhase("shades")}>
            Skip animation
          </button>
        </div>
      )}
    </div>
  );
}
