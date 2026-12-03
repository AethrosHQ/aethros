"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { getLenis } from "@/lib/motion";
import { tierInfo } from "@/lib/tiers";
import { LogoMark } from "./LogoMark";
import { shadeNumber } from "./ShadeCard";
import type { RevealedShade } from "./UrnReveal";

const FLIP_START = 1350;
const FLIP_GAP = 420;
const MYTHIC_HOLD = 700;

/** When each card flips (ms after mount). A Mythic waits a beat longer, and so does what follows it. */
function flipTimes(shades: RevealedShade[]): number[] {
  let t = FLIP_START;
  return shades.map((s) => {
    if (s.tier === 4) t += MYTHIC_HOLD;
    const at = t;
    t += s.tier === 4 ? FLIP_GAP + MYTHIC_HOLD : FLIP_GAP;
    return at;
  });
}

/**
 * The summon reveal, played once over the page: the screen dims, a thin beam of light drops, and
 * each card turns from its back (the obol) to its face, with a soft burst in its tier colour and a
 * sheen across the art. A Mythic gets a longer iridescent moment. Skippable (button or Escape);
 * never shown under reduced motion (the caller checks).
 */
export function RevealCinematic({ shades, onDone }: { shades: RevealedShade[]; onDone: () => void }) {
  const [flipped, setFlipped] = useState<boolean[]>(() => shades.map(() => false));
  const [leaving, setLeaving] = useState(false);
  const skipRef = useRef<HTMLButtonElement>(null);
  const done = useRef(false);
  const times = useRef(flipTimes(shades)).current;
  const best = shades.reduce((m, s) => Math.max(m, s.tier), 0);

  const close = (fast = false) => {
    if (done.current) return;
    done.current = true;
    setLeaving(true);
    window.setTimeout(onDone, fast ? 280 : 700);
  };

  useEffect(() => {
    shades.forEach((s) => {
      const img = new Image();
      img.src = `/api/card/${s.id}`;
    });
    getLenis()?.stop();
    skipRef.current?.focus();
    const timers = times.map((at, i) =>
      window.setTimeout(() => setFlipped((f) => f.map((v, k) => (k === i ? true : v))), at),
    );
    const end = times[times.length - 1] + (best === 4 ? 3200 : 2400);
    timers.push(window.setTimeout(() => close(), end));
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(true);
    };
    window.addEventListener("keydown", key);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener("keydown", key);
      getLenis()?.start();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Summon reveal"
      className={`cine fixed inset-0 z-[85] flex flex-col items-center justify-center overflow-hidden ${leaving ? "is-leaving" : ""} ${
        best === 4 ? "is-mythic" : ""
      }`}
      style={{ "--n": shades.length } as CSSProperties}
    >
      <div className="cine-dim absolute inset-0 bg-[#030406]/95" />
      <div className="cine-beam pointer-events-none absolute left-1/2 top-0 h-[62vh] w-px -translate-x-1/2" />
      <div className="cine-floor pointer-events-none absolute left-1/2 top-[56%] h-[40vh] w-[80vw] -translate-x-1/2" />
      <button
        ref={skipRef}
        type="button"
        onClick={() => close(true)}
        className="link-action absolute right-5 top-5 z-10 rounded-md border border-line bg-surface/70 px-3 py-1.5 sm:right-8 sm:top-7"
      >
        Skip <span aria-hidden>→</span>
      </button>
      <p className="cine-label relative mb-8 font-mono text-[11px] uppercase tracking-[0.2em] text-fg-muted">
        {shades.length} Shade{shades.length > 1 ? "s" : ""} revealed
      </p>
      <ul className="relative flex max-w-[1240px] flex-wrap items-center justify-center gap-4 px-6">
        {shades.map((s, i) => {
          const t = tierInfo(s.tier);
          return (
            <li
              key={s.id.toString()}
              className={`cine-card flip ${flipped[i] ? "is-flipped" : ""} ${s.tier === 4 ? "is-mythic" : ""}`}
              style={{ "--c": t.color, "--i": i } as CSSProperties}
            >
              <span className="cine-burst" aria-hidden />
              <div className="flip-inner aspect-square w-full">
                <div className="flip-face flex flex-col items-center justify-center gap-4 overflow-hidden rounded-lg border border-line-strong bg-surface">
                  <span className="cine-back-rings" aria-hidden />
                  <LogoMark className="relative h-[34%] w-[34%] opacity-90" />
                  <span className="relative font-mono text-[9px] uppercase tracking-[0.3em] text-fg-faint">aethros</span>
                </div>
                <div className="flip-face flip-front overflow-hidden rounded-lg border border-line bg-surface">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/card/${s.id}`} alt="" width={1000} height={1000} className="block h-full w-full" />
                  {s.tier === 4 && <span className="foil cine-foil" />}
                  <span className="cine-sheen" aria-hidden />
                </div>
              </div>
              <p className={`mt-3 flex items-center justify-between gap-2 font-mono text-[11px] transition-opacity duration-500 ${flipped[i] ? "opacity-100" : "opacity-0"}`}>
                <span className="text-fg">{shadeNumber(s.id)}</span>
                <span className="inline-flex items-center gap-1.5 uppercase tracking-[0.08em] text-fg-muted">
                  <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: t.color }} />
                  {t.name}
                </span>
              </p>
            </li>
          );
        })}
      </ul>
    </div>,
    document.body,
  );
}
