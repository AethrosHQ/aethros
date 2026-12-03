"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { prefersReducedMotion } from "@/lib/motion";

/**
 * An endless strip: the list scrolls left at a steady pace and eases almost to a stop while hovered
 * or focused. The second copy is hidden from assistive tech. Under reduced motion it is a plain,
 * horizontally scrollable row.
 */
export function Marquee({ children, label, speed = 26 }: { children: ReactNode; label: string; speed?: number }) {
  const track = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => setOn(!prefersReducedMotion()), []);
  useEffect(() => {
    const el = track.current;
    if (!on || !el) return;
    let x = 0;
    let v = speed;
    let target = speed;
    let last = 0;
    let raf = 0;
    const slow = () => (target = speed * 0.12);
    const fast = () => (target = speed);
    el.addEventListener("pointerenter", slow);
    el.addEventListener("pointerleave", fast);
    el.addEventListener("focusin", slow);
    el.addEventListener("focusout", fast);
    const loop = (now: number) => {
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      v += (target - v) * Math.min(1, dt * 4);
      const half = el.scrollWidth / 2;
      if (half > 0) x = (x + v * dt) % half;
      el.style.transform = `translate3d(${-x.toFixed(2)}px,0,0)`;
      raf = requestAnimationFrame(loop);
    };
    const onVis = () => {
      cancelAnimationFrame(raf);
      last = 0;
      if (!document.hidden) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
      el.removeEventListener("pointerenter", slow);
      el.removeEventListener("pointerleave", fast);
      el.removeEventListener("focusin", slow);
      el.removeEventListener("focusout", fast);
    };
  }, [on, speed]);

  if (!on)
    return (
      <ul className="no-scrollbar flex min-w-0 items-center overflow-x-auto" aria-label={label}>
        {children}
      </ul>
    );
  return (
    <div className="marquee-mask min-w-0 flex-1 overflow-hidden">
      <div ref={track} className="flex w-max will-change-transform">
        <ul className="flex items-center" aria-label={label}>
          {children}
        </ul>
        <ul className="flex items-center" aria-hidden>
          {children}
        </ul>
      </div>
    </div>
  );
}
