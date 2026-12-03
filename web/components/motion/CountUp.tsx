"use client";
import { useEffect, useRef, useState } from "react";
import { easeOutExpo } from "@/lib/motion";

const STEPS = 1_000_000n;

/**
 * Counts a bigint up from zero when it scrolls into view. Every frame shows `format(to × k / 1e6)`
 * computed in bigint, so money is never a float. Screen readers get the final value only.
 */
export function CountUp({ to, format, duration = 1600 }: { to: bigint; format: (v: bigint) => string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [text, setText] = useState(() => format(to));
  const played = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || played.current || !document.documentElement.classList.contains("motion")) {
      setText(format(to));
      return;
    }
    setText(format(0n));
    let raf = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        played.current = true;
        const start = performance.now();
        const frame = (now: number) => {
          const p = Math.min(1, (now - start) / duration);
          const k = BigInt(Math.round(easeOutExpo(p) * 1_000_000));
          setText(format((to * k) / STEPS));
          if (p < 1) raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [to, format, duration]);

  return (
    <>
      <span ref={ref} aria-hidden>
        {text}
      </span>
      <span className="sr-only">{format(to)}</span>
    </>
  );
}
