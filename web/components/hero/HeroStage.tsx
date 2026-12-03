"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { gsap, initGsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { prefersReducedMotion } from "@/lib/motion";
import type { HeroScroll } from "./ObolScene";

const ObolScene = dynamic(() => import("./ObolScene"), { ssr: false });

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * The hero's 3D stage: a static, well-lit render of the obol first (and only, under reduced
 * motion or without WebGL), then the live WebGL scene fading in over it once its first frames are
 * drawn. Rendering pauses while the hero is off screen. Also drives the scroll hand-off: the copy
 * drifts up and fades as the coin flips away.
 */
export function HeroStage() {
  const root = useRef<HTMLDivElement>(null);
  const scroll = useRef<HeroScroll>({ p: 0 }).current;
  const [webgl, setWebgl] = useState(false);
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState(true);
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    if (prefersReducedMotion() || !hasWebGL()) return;
    const mq = window.matchMedia("(max-width: 1023px)");
    const sync = () => setCompact(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    // Let the page settle (and the loader lift) before the 3D chunk competes for the main thread.
    const idle = window.setTimeout(() => setWebgl(true), 250);
    return () => {
      mq.removeEventListener("change", sync);
      window.clearTimeout(idle);
    };
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setActive(e.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useGSAP(
    () => {
      initGsap();
      const hero = root.current?.closest("section");
      if (!hero) return;
      ScrollTrigger.create({
        trigger: hero,
        start: "top top",
        end: "bottom top",
        onUpdate: (self) => {
          scroll.p = self.progress;
        },
      });
      if (prefersReducedMotion()) return;
      const copy = hero.querySelectorAll("[data-hero-copy]");
      gsap.to(copy, {
        yPercent: -18,
        opacity: 0,
        ease: "none",
        stagger: 0.04,
        scrollTrigger: { trigger: hero, start: "top top", end: "bottom 15%", scrub: true },
      });
    },
    { scope: root },
  );

  return (
    <div ref={root} className="hero-stage pointer-events-none absolute inset-0 -z-10" aria-hidden>
      <div className="hero-glow absolute inset-0" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/hero/obol.webp"
        alt=""
        width={900}
        height={900}
        decoding="async"
        fetchPriority="low"
        className={`hero-still transition-opacity duration-1000 ${ready ? "opacity-0" : "opacity-100"}`}
      />
      {webgl && (
        <div className={`absolute inset-0 transition-opacity duration-[1400ms] ease-expo ${ready ? "opacity-100" : "opacity-0"}`}>
          <ObolScene scroll={scroll} active={active} compact={compact} onReady={() => setReady(true)} />
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-canvas" />
    </div>
  );
}
