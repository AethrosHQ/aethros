"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { finePointer, prefersReducedMotion, springStep } from "@/lib/motion";

/**
 * Pulls its child toward the cursor while the pointer is near, then springs back. Desktop only;
 * a plain inline-block wrapper everywhere else.
 */
export function Magnetic({ children, strength = 0.32, radius = 70, className = "" }: {
  children: ReactNode;
  strength?: number;
  radius?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !finePointer() || prefersReducedMotion()) return;
    const sx = { x: 0, v: 0 };
    const sy = { x: 0, v: 0 };
    let tx = 0;
    let ty = 0;
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.032, (now - (last || now)) / 1000 || 0.016);
      last = now;
      springStep(sx, tx, dt, 220, 20);
      springStep(sy, ty, dt, 220, 20);
      el.style.transform = `translate3d(${sx.x.toFixed(2)}px, ${sy.x.toFixed(2)}px, 0)`;
      const settled = Math.abs(sx.x - tx) < 0.05 && Math.abs(sy.x - ty) < 0.05 && Math.abs(sx.v) + Math.abs(sy.v) < 0.05;
      if (settled) {
        raf = 0;
        last = 0;
      } else raf = requestAnimationFrame(loop);
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(loop);
    };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const near = Math.abs(dx) < r.width / 2 + radius && Math.abs(dy) < r.height / 2 + radius;
      const nx = near ? dx * strength : 0;
      const ny = near ? dy * strength : 0;
      if (nx !== tx || ny !== ty) {
        tx = nx;
        ty = ny;
        kick();
      }
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      cancelAnimationFrame(raf);
    };
  }, [strength, radius]);
  return (
    <span ref={ref} className={`inline-block will-change-transform ${className}`}>
      {children}
    </span>
  );
}
