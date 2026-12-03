"use client";
import { useEffect, useRef, useState } from "react";
import { CountUp } from "@/components/motion/CountUp";
import { GENESIS_WAVE } from "@/lib/protocol";
import { waveProgress } from "@/lib/roadmap";
import { useStats } from "@/lib/use-stats";

const fmtInt = (v: bigint) => v.toLocaleString("en-US");

/** Live Genesis wave progress: minted / 333, a fill that eases to the value, a count-up. */
export function GenesisProgress() {
  const { data } = useStats();
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        setSeen(true);
        io.disconnect();
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const minted = data ? (data.launched ? Number(data.totalMinted) : 0) : null;
  const shown = minted === null ? null : Math.min(minted, GENESIS_WAVE);
  const p = shown === null ? 0 : waveProgress(shown, GENESIS_WAVE);
  const pct = Math.round(p * 1000) / 10;

  return (
    <div ref={ref} className="mt-4 max-w-md">
      <div className="flex items-baseline justify-between gap-4 font-mono text-[12px] tabular-nums">
        <span className="text-fg">
          {shown === null ? "—" : <CountUp to={BigInt(shown)} format={fmtInt} duration={1800} />}
          <span className="text-fg-faint"> / {GENESIS_WAVE} minted</span>
        </span>
        <span className="text-fg-faint">{shown === null ? "loading" : `${pct}% · ${GENESIS_WAVE - shown} left`}</span>
      </div>
      <div
        className="relative mt-2.5 h-1 w-full overflow-hidden rounded-full bg-line"
        role="progressbar"
        aria-label="Genesis wave minted"
        aria-valuemin={0}
        aria-valuemax={GENESIS_WAVE}
        aria-valuenow={shown ?? undefined}
      >
        <span className="rm-fill" style={{ width: seen && p > 0 ? `max(6px, ${p * 100}%)` : "0%" }} />
      </div>
    </div>
  );
}
