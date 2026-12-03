"use client";
import { useRef } from "react";
import { gsap, initGsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { prefersReducedMotion } from "@/lib/motion";
import type { Phase } from "@/lib/roadmap";
import { GenesisProgress } from "./GenesisProgress";
import { StatusChip } from "./StatusChip";

const NODE: Record<Phase["id"], string> = { now: "rm-node-gold", next: "rm-node-cyan", later: "rm-node-muted" };
const EDGE: Record<Phase["id"], string> = {
  now: "from-[#f0c058]/70 via-[#f0c058]/20",
  next: "from-accent/60 via-accent/15",
  later: "from-fg-faint/50 via-fg-faint/10",
};

/**
 * The roadmap timeline: a hairline spine on the left that fills as you scroll (scrubbed), obol
 * nodes that light up as they reach the viewport centre, and phase cards that rise in. With
 * reduced motion the spine is drawn and every node is lit.
 */
export function RoadmapTimeline({ phases }: { phases: Phase[] }) {
  const root = useRef<HTMLOListElement>(null);

  useGSAP(
    () => {
      const el = root.current;
      if (!el) return;
      const nodes = gsap.utils.toArray<HTMLElement>("[data-node]", el);
      const fill = el.querySelector<HTMLElement>("[data-spine-fill]");
      if (prefersReducedMotion() || !document.documentElement.classList.contains("motion")) {
        nodes.forEach((n) => n.classList.add("is-lit"));
        if (fill) gsap.set(fill, { scaleY: 1 });
        return;
      }
      initGsap();
      if (fill)
        gsap.fromTo(
          fill,
          { scaleY: 0 },
          {
            scaleY: 1,
            ease: "none",
            scrollTrigger: { trigger: el, start: "top 55%", end: "bottom 55%", scrub: 0.5 },
          },
        );
      nodes.forEach((n) =>
        ScrollTrigger.create({
          trigger: n,
          start: "center 55%",
          onEnter: () => n.classList.add("is-lit"),
          onLeaveBack: () => n.classList.remove("is-lit"),
        }),
      );
    },
    { scope: root },
  );

  return (
    <ol ref={root} className="relative flex flex-col gap-8 sm:gap-12">
      <span aria-hidden className="rm-spine left-[8px] top-[30px] sm:left-[11px] sm:top-[38px]">
        <span data-spine-fill className="rm-spine-fill" />
      </span>
      {phases.map((p) => (
        <li key={p.id} className="relative grid grid-cols-[17px_minmax(0,1fr)] gap-x-4 sm:grid-cols-[23px_minmax(0,1fr)] sm:gap-x-8">
          <div className="flex justify-center pt-[22px] sm:pt-[30px]">
            <span data-node className={`rm-node ${NODE[p.id]}`} aria-hidden />
          </div>
          <article
            aria-labelledby={`phase-${p.id}`}
            className="rv panel relative overflow-hidden"
            style={{ ["--d" as string]: "80ms" }}
          >
            <span aria-hidden className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r ${EDGE[p.id]} to-transparent`} />
            <div className="grid lg:grid-cols-[280px_minmax(0,1fr)]">
              <header className="flex flex-col gap-3 border-b border-line p-5 sm:p-7 lg:border-b-0 lg:border-r">
                <p className="label">
                  <span className="text-fg-muted">{p.index}</span> / {p.when}
                </p>
                <h3 id={`phase-${p.id}`} className="text-[26px] leading-none tracking-display sm:text-[30px]">
                  {p.name}
                </h3>
                <StatusChip status={p.status} className="self-start" />
                <p className="mt-1 max-w-sm text-[14px] leading-relaxed text-fg-muted">{p.summary}</p>
              </header>
              <ul className="rv-stagger flex flex-col px-5 sm:px-7">
                {p.items.map((it) => (
                  <li
                    key={it.text}
                    className="grid gap-x-6 gap-y-2.5 border-b border-line py-4 last:border-b-0 sm:grid-cols-[112px_minmax(0,1fr)] sm:py-5"
                  >
                    <div className="sm:pt-[1px]">
                      <StatusChip status={it.status} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[15px] leading-relaxed text-fg">{it.text}</p>
                      {it.meta && <p className="mt-1.5 font-mono text-[11.5px] text-fg-muted/80">{it.meta}</p>}
                      {it.genesisProgress && <GenesisProgress />}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </article>
        </li>
      ))}
    </ol>
  );
}
