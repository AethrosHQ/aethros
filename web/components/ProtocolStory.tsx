"use client";
import { useRef, type ReactNode } from "react";
import { gsap, initGsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { prefersReducedMotion } from "@/lib/motion";

const FLOW = [
  {
    step: "Commit",
    body: "Pay count × price to the Urn. The best tier the Reserve can cover is locked in escrow.",
    meta: "85% reserve · 10% pool · 5% treasury",
  },
  {
    step: "Reveal",
    body: "Once the target block passes, anyone reveals. The seed comes from its ArbSys block hash.",
    meta: "target = block + 2 · expires after 256",
  },
  {
    step: "Shade wallet",
    body: "Each Shade is an ERC-6551 account holding 0.5× to 8× the price. It cannot be spent.",
    meta: "ERC-721 + ERC-6551 · locked",
  },
  {
    step: "Harvest",
    body: "Once a day the pool is shared across every living Shade by tier weight.",
    meta: "every 24 h · 1% bounty · cap 0.1 HYPE",
  },
  {
    step: "Ascend",
    body: "Burn the Shade and receive 95% of everything in its wallet.",
    meta: "95% out · 5% fee to pool",
  },
];

// Path geometry (viewBox units). Node centres match the five grid columns at full width.
const W = 1152;
const MID = 44;
const NODES = [0, 1, 2, 3, 4].map((i) => ((W - 4 * 16) / 5) * (i + 0.5) + i * 16);
const PATH = (() => {
  let d = `M0 ${MID} C ${NODES[0] * 0.5} ${MID} ${NODES[0] * 0.5} ${MID} ${NODES[0]} ${MID}`;
  for (let i = 0; i < 4; i++) {
    const a = NODES[i];
    const b = NODES[i + 1];
    const y = i % 2 ? MID + 30 : MID - 30;
    d += ` C ${a + 70} ${y} ${b - 70} ${y} ${b} ${MID}`;
  }
  d += ` C ${NODES[4] + 50} ${MID} ${W - 30} ${MID} ${W} ${MID}`;
  return d;
})();

const ink = "#263040";
const faint = "#5B6573";
const accent = "#7FE7F2";

/** Mini illustrations, drawn in their final state; the timeline animates into them. */
function Illus({ i }: { i: number }) {
  const common = { viewBox: "0 0 200 64", className: "h-16 w-full", fill: "none", "aria-hidden": true } as const;
  if (i === 0)
    return (
      <svg {...common}>
        {[
          ["85", 150, accent],
          ["10", 18, "#8B96A5"],
          ["5", 9, faint],
        ].map(([label, w, c], k) => (
          <g key={k} transform={`translate(0 ${8 + k * 18})`}>
            <rect width="160" height="6" rx="3" fill="#131922" />
            <rect data-bar width={w as number} height="6" rx="3" fill={c as string} />
            <text x="168" y="7" fill={faint} fontSize="10" fontFamily="var(--font-geist-mono)">
              {label}%
            </text>
          </g>
        ))}
      </svg>
    );
  if (i === 1)
    return (
      <svg {...common}>
        <rect x="0.5" y="10.5" width="22" height="22" rx="3" stroke={ink} />
        <rect x="6.5" y="16.5" width="10" height="10" rx="1.5" stroke={faint} />
        <text data-hash x="32" y="20" fill={faint} fontSize="10" fontFamily="var(--font-geist-mono)">
          0x9c41e7a0…d2f3
        </text>
        <text data-tier x="32" y="40" fill={accent} fontSize="12" fontFamily="var(--font-geist-mono)" letterSpacing="1">
          EPIC · 1.5×
        </text>
      </svg>
    );
  if (i === 2)
    return (
      <svg {...common}>
        <path data-shackle d="M84 30v-9a16 16 0 0 1 32 0v9" stroke={faint} strokeWidth="2.5" strokeLinecap="round" />
        <rect data-lockbody x="76" y="29" width="48" height="32" rx="5" fill="#131922" stroke={accent} strokeWidth="1.2" />
        <circle cx="100" cy="43" r="3.5" fill={accent} />
        <path d="M100 46v6" stroke={accent} strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  if (i === 3)
    return (
      <svg {...common}>
        <rect x="40" y="2.5" width="120" height="12" rx="6" fill="#131922" stroke={ink} />
        <rect data-pool x="42" y="4.5" width="116" height="8" rx="4" fill={accent} opacity="0.35" />
        {[60, 100, 140].map((x, k) => (
          <g key={x}>
            <circle data-drop cx={x} cy="40" r="2.5" fill={accent} />
            <rect data-wallet x={x - 12} y="48.5" width="24" height="14" rx="3" fill="#131922" stroke={k === 1 ? accent : faint} />
          </g>
        ))}
      </svg>
    );
  return (
    <svg {...common}>
      <path
        data-shade
        d="M40 6c9 0 14 6 14 15s-1 15 1 21c-7 1.5-14 1-20-1.6S26 34 26 28v-6c0-9 5-16 14-16Z"
        fill="#E6EDF3"
        opacity="0.9"
      />
      <ellipse data-shade cx="40" cy="21" rx="7" ry="6.4" fill="#07090D" />
      <line x1="70" y1="32" x2="186" y2="32" stroke="#131922" strokeWidth="6" strokeLinecap="round" />
      <line data-out x1="70" y1="32" x2="176" y2="32" stroke={accent} strokeWidth="6" strokeLinecap="round" />
      <text x="70" y="54" fill={faint} fontSize="10" fontFamily="var(--font-geist-mono)">
        95% out
      </text>
      <text x="150" y="54" fill={faint} fontSize="10" fontFamily="var(--font-geist-mono)">
        5% fee
      </text>
    </svg>
  );
}

/** Each step's illustration as a short timeline from its start state into the drawn final state. */
function illusTimeline(card: Element, i: number): gsap.core.Timeline {
  const q = (s: string) => card.querySelectorAll(s);
  const tl = gsap.timeline();
  if (i === 0) tl.from(q("[data-bar]"), { scaleX: 0, transformOrigin: "0% 50%", duration: 0.5, stagger: 0.1, ease: "expo.out" });
  if (i === 1)
    tl.from(q("[data-hash]"), { opacity: 0, duration: 0.15 })
      .fromTo(
        q("[data-tier]"),
        { opacity: 0 },
        { opacity: 1, duration: 0.5, scrambleText: { text: "EPIC · 1.5×", chars: "0123456789abcdef", speed: 0.6 } },
      );
  if (i === 2)
    tl.from(q("[data-shackle]"), { y: -9, duration: 0.45, ease: "back.out(2)" }).from(
      q("[data-lockbody]"),
      { stroke: "#263040", duration: 0.25 },
      "<0.2",
    );
  if (i === 3)
    tl.from(q("[data-drop]"), { y: -24, opacity: 0, duration: 0.45, stagger: 0.08, ease: "power2.in" })
      .from(q("[data-pool]"), { opacity: 0.9, duration: 0.3 }, 0)
      .from(q("[data-wallet]"), { stroke: "#263040", duration: 0.2, stagger: 0.08 }, "<0.25");
  if (i === 4)
    tl.to(q("[data-shade]"), { opacity: 0.15, scale: 1.15, transformOrigin: "50% 60%", duration: 0.45, ease: "power2.out" })
      .from(q("[data-out]"), { scaleX: 0, transformOrigin: "0% 50%", duration: 0.5, ease: "expo.out" }, "<0.1");
  return tl;
}

/**
 * "How the protocol works" as a pinned, scroll-scrubbed story on desktop: a path draws through the
 * five steps while a small obol travels along it, and each step lights up with its illustration
 * and decoding meta line. On smaller screens it is a vertical timeline that animates as it enters.
 * Under reduced motion everything is shown in its final state.
 */
export function ProtocolStory({ head }: { head: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      initGsap();
      if (prefersReducedMotion()) return;
      const el = root.current!;
      const cards = gsap.utils.toArray<HTMLElement>("[data-step]", el);
      const metas = gsap.utils.toArray<HTMLElement>("[data-meta]", el);
      const mm = gsap.matchMedia();

      mm.add("(min-width: 1024px)", () => {
        const draw = el.querySelector<SVGPathElement>("[data-draw]")!;
        const token = el.querySelector<SVGGElement>("[data-token]")!;
        const nodes = gsap.utils.toArray<SVGCircleElement>("[data-node]", el);
        // Fraction of the path length at each node, so the line and the token meet each step exactly.
        const total = draw.getTotalLength();
        const fr = NODES.map((x) => {
          let lo = 0;
          let hi = total;
          for (let k = 0; k < 24; k++) {
            const m = (lo + hi) / 2;
            if (draw.getPointAtLength(m).x < x) lo = m;
            else hi = m;
          }
          return lo / total;
        });

        gsap.set(token, { opacity: 1 });
        const tl = gsap.timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: el,
            start: "top top",
            end: () => `+=${window.innerHeight * 3.4}`,
            scrub: 0.7,
            pin: true,
            anticipatePin: 1,
            invalidateOnRefresh: true,
          },
        });
        tl.set(draw, { drawSVG: "0% 0%" }, 0);
        tl.set(cards, { opacity: 0.38 }, 0);
        tl.set(metas, { opacity: 0 }, 0);
        tl.set(nodes, { attr: { r: 3 }, fill: "#131922", stroke: ink }, 0);
        let prev = 0;
        fr.forEach((f, i) => {
          const at = i * 1.1 + 0.1;
          tl.to(draw, { drawSVG: `0% ${f * 100}%`, duration: 0.7 }, at);
          tl.to(token, { motionPath: { path: draw, align: draw, alignOrigin: [0.5, 0.5], start: prev, end: f }, duration: 0.7 }, at);
          tl.to(nodes[i], { attr: { r: 5 }, fill: accent, stroke: accent, duration: 0.15 }, at + 0.62);
          if (i > 0) tl.to(cards[i - 1], { borderColor: "#263040", backgroundColor: "rgba(13,17,23,1)", duration: 0.2 }, at + 0.55);
          tl.to(
            cards[i],
            { opacity: 1, borderColor: "rgba(127,231,242,0.45)", backgroundColor: "rgba(19,25,34,1)", duration: 0.2 },
            at + 0.55,
          );
          tl.fromTo(
            metas[i],
            { opacity: 0 },
            { opacity: 1, duration: 0.45, scrambleText: { text: FLOW[i].meta, chars: "0123456789·%×", speed: 0.5 } },
            at + 0.62,
          );
          tl.add(illusTimeline(cards[i], i), at + 0.62);
          prev = f;
        });
        tl.to(draw, { drawSVG: "0% 100%", duration: 0.5 }, 5.6);
        tl.to(token, { motionPath: { path: draw, align: draw, alignOrigin: [0.5, 0.5], start: prev, end: 1 }, duration: 0.5 }, 5.6);
        tl.to(cards[4], { borderColor: "#263040", backgroundColor: "rgba(13,17,23,1)", duration: 0.2 }, 6.0);
      });

      mm.add("(max-width: 1023px)", () => {
        const line = el.querySelector("[data-vline]");
        if (line)
          gsap.from(line, {
            scaleY: 0,
            transformOrigin: "50% 0%",
            ease: "none",
            scrollTrigger: { trigger: el.querySelector("ol"), start: "top 70%", end: "bottom 60%", scrub: true },
          });
        cards.forEach((card, i) => {
          const tl = gsap.timeline({ scrollTrigger: { trigger: card, start: "top 82%", once: true } });
          tl.from(card, { opacity: 0, y: 24, duration: 0.8, ease: "expo.out" })
            .fromTo(
              metas[i],
              { opacity: 0 },
              { opacity: 1, duration: 0.6, scrambleText: { text: FLOW[i].meta, chars: "0123456789·%×", speed: 0.5 } },
              0.2,
            )
            .add(illusTimeline(card, i), 0.25);
        });
      });

      // Pins change the page height: let every other trigger re-measure.
      ScrollTrigger.refresh();
    },
    { scope: root },
  );

  return (
    <div ref={root} className="lg:flex lg:min-h-screen lg:flex-col lg:justify-center lg:py-10">
      {head}
      <div className="relative">
        <svg viewBox={`0 0 ${W} 88`} className="mb-5 hidden w-full overflow-visible lg:block" aria-hidden fill="none">
          <defs>
            <linearGradient id="story-line" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor={accent} stopOpacity="0.1" />
              <stop offset="0.6" stopColor={accent} stopOpacity="0.8" />
              <stop offset="1" stopColor="#ffffff" />
            </linearGradient>
            <radialGradient id="story-coin" cx="0.35" cy="0.35" r="0.75">
              <stop offset="0" stopColor="#FFE9B0" />
              <stop offset="0.55" stopColor="#D7A54A" />
              <stop offset="1" stopColor="#7A5212" />
            </radialGradient>
            <filter id="story-glow" x="-200%" y="-200%" width="500%" height="500%">
              <feGaussianBlur stdDeviation="5" />
            </filter>
          </defs>
          <path d={PATH} stroke={ink} strokeWidth="1" strokeDasharray="2 6" />
          <path data-draw d={PATH} stroke="url(#story-line)" strokeWidth="1.5" strokeLinecap="round" />
          {NODES.map((x) => (
            <circle key={x} data-node cx={x} cy={MID} r="5" fill={accent} stroke={accent} />
          ))}
          <g data-token opacity="0">
            <circle r="13" fill={accent} opacity="0.55" filter="url(#story-glow)" />
            <circle r="8.5" fill="url(#story-coin)" stroke="#3A2709" strokeWidth="0.8" />
            <circle r="5.5" stroke="#9C6A14" strokeWidth="0.8" />
          </g>
        </svg>
        <span data-vline aria-hidden className="absolute bottom-6 left-[19px] top-6 w-px bg-gradient-to-b from-accent/70 via-line-strong to-line lg:hidden" />
        <ol className="grid gap-4 pl-11 lg:grid-cols-5 lg:pl-0">
          {FLOW.map((f, i) => (
            <li key={f.step} className="relative">
              <span
                aria-hidden
                className="absolute -left-[31px] top-6 h-2.5 w-2.5 rounded-full border border-accent bg-canvas lg:hidden"
              />
              <div data-step className="panel flex h-full flex-col gap-3 p-4 sm:p-5">
                <span className="flex items-baseline gap-3">
                  <span className="font-mono text-[11px] text-fg-faint">0{i + 1}</span>
                  <h3 className="text-[17px] font-semibold tracking-tight">{f.step}</h3>
                </span>
                <p className="text-[13.5px] leading-relaxed text-fg-muted lg:min-h-[88px]">{f.body}</p>
                <div className="mt-auto border-t border-line pt-3">
                  <Illus i={i} />
                </div>
                <p data-meta className="font-mono text-[11px] leading-relaxed text-fg-faint lg:min-h-[34px]">
                  {f.meta}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
