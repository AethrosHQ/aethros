"use client";
import Lenis from "lenis";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { decodeText, finePointer, prefersReducedMotion, setLenis } from "@/lib/motion";

/**
 * The site-wide motion layer: Lenis inertial scroll, scroll reveals (.rv, .rv-stagger, .rv-line),
 * decoding eyebrow labels ([data-decode]), the cursor spotlight over the dot grid, the film grain
 * and vignette, and the route progress hairline. Without motion everything renders final.
 */
export function MotionRoot() {
  const path = usePathname();
  const spot = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const lenisRef = useRef<Lenis | null>(null);

  // Lenis
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const l = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      anchors: { offset: -96 },
      allowNestedScroll: true,
      autoRaf: true,
      stopInertiaOnNavigate: true,
    });
    lenisRef.current = l;
    setLenis(l);
    return () => {
      setLenis(null);
      l.destroy();
      lenisRef.current = null;
    };
  }, []);

  // Reveals and decoding labels, including nodes added after the first paint.
  useEffect(() => {
    const html = document.documentElement;
    if (!html.classList.contains("motion")) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          el.classList.add("is-in");
          if (el.hasAttribute("data-decode")) decodeText(el);
          io.unobserve(el);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.01 },
    );
    const SEL = ".rv, .rv-stagger, .rv-line, [data-decode]";
    const scan = (root: ParentNode) => {
      root.querySelectorAll<HTMLElement>(SEL).forEach((el) => {
        if (!el.classList.contains("is-in") && !el.dataset.rvSeen) {
          el.dataset.rvSeen = "1";
          io.observe(el);
        }
      });
    };
    scan(document);
    const mo = new MutationObserver((muts) => {
      for (const m of muts)
        m.addedNodes.forEach((n) => {
          if (n.nodeType !== 1) return;
          const el = n as HTMLElement;
          if (el.matches?.(SEL) && !el.dataset.rvSeen) {
            el.dataset.rvSeen = "1";
            io.observe(el);
          }
          scan(el);
        });
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, []);

  // Cursor spotlight: desktop only, written to CSS variables once per frame.
  useEffect(() => {
    const el = spot.current;
    if (!el || !finePointer() || prefersReducedMotion()) return;
    let raf = 0;
    let x = -999;
    let y = -999;
    const move = (e: PointerEvent) => {
      x = e.clientX;
      y = e.clientY;
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          el.style.setProperty("--mx", `${x}px`);
          el.style.setProperty("--my", `${y}px`);
          el.classList.add("is-on");
        });
    };
    const leave = () => el.classList.remove("is-on");
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, []);

  // Route progress: starts on an internal link click, completes when the path changes.
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
      el.getAnimations().forEach((an) => an.cancel());
      el.animate(
        [
          { opacity: 1, transform: "scaleX(0)" },
          { opacity: 1, transform: "scaleX(0.72)" },
        ],
        { duration: 1400, easing: "cubic-bezier(.16,1,.3,1)", fill: "forwards" },
      );
    };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, []);

  useEffect(() => {
    const el = bar.current;
    if (el && el.getAnimations().length) {
      el.getAnimations().forEach((an) => an.commitStyles?.());
      el.getAnimations().forEach((an) => an.cancel());
      el.animate([{ transform: "scaleX(1)", opacity: 1 }, { transform: "scaleX(1)", opacity: 0 }], {
        duration: 500,
        easing: "ease-out",
        fill: "forwards",
      });
    }
    lenisRef.current?.scrollTo(0, { immediate: true, force: true });
    lenisRef.current?.resize();
  }, [path]);

  return (
    <>
      <div className="dotgrid" aria-hidden />
      <div ref={spot} className="spotlight" aria-hidden />
      <div className="vignette" aria-hidden />
      <div className="grain" aria-hidden />
      <div ref={bar} className="route-progress" aria-hidden />
    </>
  );
}
