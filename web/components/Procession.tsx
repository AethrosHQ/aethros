"use client";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useDeployment } from "@/lib/deployment-context";
import { formatHype } from "@/lib/format";
import { finePointer, getLenis, prefersReducedMotion, springStep } from "@/lib/motion";
import { PROCESSION_SHADES } from "@/lib/samples";
import { multLabel, oddsLabel, tierInfo } from "@/lib/tiers";
import { useStats } from "@/lib/use-stats";
import { DownloadPfp, shadeNumber } from "./ShadeCard";
import { Hype, TierDot, TierTag } from "./ui";

type Item = {
  key: string;
  tier: number;
  src: string;
  title: string;
  meta: string;
  /** Live Shade id; samples have none. */
  id?: string;
  value?: string;
};

function useItems(): { items: Item[]; live: boolean } {
  const deployed = useDeployment();
  const { data: s } = useStats();
  return useMemo(() => {
    if (deployed && s?.launched && s.leaderboard.length >= 6) {
      return {
        live: true,
        items: s.leaderboard.slice(0, 18).map((e) => ({
          key: `id-${e.id}`,
          tier: e.tier,
          src: `/api/pfp/${e.id}`,
          title: shadeNumber(e.id),
          meta: `◈ ${formatHype(BigInt(e.value), 2)}`,
          id: e.id,
          value: e.value,
        })),
      };
    }
    return {
      live: false,
      items: PROCESSION_SHADES.map((p, i) => ({
        key: `s-${i}`,
        tier: p.tier,
        src: `/api/sample/${i}`,
        title: tierInfo(p.tier).name,
        meta: multLabel(tierInfo(p.tier).multBps),
      })),
    };
  }, [deployed, s]);
}

/** One Shade tile: 3D tilt on a spring, a sheen that follows the cursor, foil or gold ring by tier. */
function Tile({ item, onOpen, hidden }: { item: Item; onOpen: (i: Item) => void; hidden?: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !finePointer() || prefersReducedMotion()) return;
    const rx = { x: 0, v: 0 };
    const ry = { x: 0, v: 0 };
    const sc = { x: 1, v: 0 };
    let t = { rx: 0, ry: 0, s: 1 };
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.032, last ? (now - last) / 1000 : 0.016);
      last = now;
      springStep(rx, t.rx, dt, 180, 18);
      springStep(ry, t.ry, dt, 180, 18);
      springStep(sc, t.s, dt, 220, 22);
      el.style.setProperty("--rx", `${rx.x.toFixed(2)}deg`);
      el.style.setProperty("--ry", `${ry.x.toFixed(2)}deg`);
      el.style.setProperty("--ts", sc.x.toFixed(4));
      const moving = Math.abs(rx.x - t.rx) + Math.abs(ry.x - t.ry) + Math.abs(sc.x - t.s) > 0.01 || Math.abs(rx.v) + Math.abs(ry.v) > 0.05;
      if (moving) raf = requestAnimationFrame(loop);
      else {
        raf = 0;
        last = 0;
      }
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(loop);
    };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      t = { rx: (0.5 - py) * 16, ry: (px - 0.5) * 20, s: 1.04 };
      el.style.setProperty("--sa", `${100 + (px - 0.5) * 50}deg`);
      el.style.setProperty("--sp", `${(px * 70 + py * 30).toFixed(1)}%`);
      el.style.setProperty("--gx", `${(px * 100).toFixed(1)}%`);
      el.style.setProperty("--gy", `${(py * 100).toFixed(1)}%`);
      el.style.setProperty("--so", "1");
      kick();
    };
    const leave = () => {
      t = { rx: 0, ry: 0, s: 1 };
      el.style.setProperty("--so", "0");
      kick();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      cancelAnimationFrame(raf);
    };
  }, []);
  const t = tierInfo(item.tier);
  return (
    <button
      ref={ref}
      type="button"
      onClick={() => onOpen(item)}
      tabIndex={hidden ? -1 : undefined}
      aria-hidden={hidden || undefined}
      aria-label={hidden ? undefined : `${item.id ? `Shade ${item.title}` : `A sample ${t.name} Shade`}, open details`}
      className="tile3d group relative block w-[188px] shrink-0 cursor-pointer text-left sm:w-[232px]"
    >
      <span
        className={`relative block overflow-hidden rounded-lg border border-line bg-surface transition-colors duration-300 group-hover:border-line-strong ${
          item.tier === 3 ? "gold-ring" : ""
        }`}
      >
        <span className="relative block aspect-square overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.src} alt="" width={512} height={512} loading="lazy" decoding="async" className="block h-full w-full" draggable={false} />
          {item.tier === 4 && <span className="foil" />}
          <span className="sheen" />
          <span className="glare" />
        </span>
        <span className="flex items-center justify-between gap-2 border-t border-line px-3 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-fg-muted">
          <span className="flex min-w-0 items-center gap-1.5 truncate">
            <TierDot tier={item.tier} className="!h-1.5 !w-1.5" />
            {item.title}
          </span>
          <span className="shrink-0 text-fg-faint">{item.meta}</span>
        </span>
      </span>
    </button>
  );
}

/** Detail drawer: the art large, the tier's numbers, and for live Shades the card and PFP. */
function Drawer({ item, onClose }: { item: Item | null; onClose: () => void }) {
  const [shown, setShown] = useState<Item | null>(item);
  const [open, setOpen] = useState(false);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (item) {
      returnTo.current = document.activeElement as HTMLElement | null;
      setShown(item);
      const r = requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)));
      getLenis()?.stop();
      return () => cancelAnimationFrame(r);
    }
    setOpen(false);
    getLenis()?.start();
    const t = window.setTimeout(() => setShown(null), 600);
    returnTo.current?.focus?.();
    return () => window.clearTimeout(t);
  }, [item]);

  useEffect(() => {
    if (open) closeBtn.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!item) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [item, onClose]);

  if (!shown) return null;
  const t = tierInfo(shown.tier);
  return createPortal(
    <div className="fixed inset-0 z-[75]" role="dialog" aria-modal="true" aria-label={`${shown.title} details`}>
      <button
        type="button"
        aria-label="Close details"
        tabIndex={-1}
        onClick={onClose}
        className={`absolute inset-0 bg-canvas/70 backdrop-blur-sm transition-opacity duration-500 ${open ? "opacity-100" : "opacity-0"}`}
      />
      <aside
        data-lenis-prevent
        className={`absolute inset-y-0 right-0 flex w-full max-w-[520px] flex-col overflow-y-auto border-l border-line bg-surface transition-transform duration-700 ease-expo ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-7">
          <TierTag tier={shown.tier} />
          <button ref={closeBtn} type="button" onClick={onClose} className="link-action">
            Close <span aria-hidden>✕</span>
          </button>
        </div>
        <div className="flex flex-col gap-7 p-5 sm:p-7">
          <div className={`relative overflow-hidden rounded-lg border border-line ${shown.tier === 3 ? "gold-ring" : ""}`}>
            {/* The tile art (already cached) shows at once; the full card fades in over it. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={shown.src}
              alt={shown.id ? "" : `A sample ${t.name} Shade`}
              width={512}
              height={512}
              className="block aspect-square h-auto w-full"
            />
            {shown.id && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={shown.id}
                src={`/api/card/${shown.id}`}
                alt={`Shade ${shown.title}, ${t.name}`}
                width={1000}
                height={1000}
                onLoad={(e) => e.currentTarget.classList.remove("opacity-0")}
                className="absolute inset-0 block h-full w-full opacity-0 transition-opacity duration-700"
              />
            )}
            {shown.tier === 4 && <span className="foil" />}
          </div>
          <div>
            <p className="label">{shown.id ? "Shade" : "Preview"}</p>
            <h3 className="mt-2 text-[30px] leading-none tracking-display">{shown.id ? shown.title : t.name}</h3>
            {!shown.id && (
              <p className="mt-3 text-[13.5px] leading-relaxed text-fg-muted">
                A preview composed from a curated seed with the same layers and derivation as a minted Shade. Real Shades
                appear here once the Genesis wave opens.
              </p>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line font-mono text-[13px]">
            {[
              ["Odds", `≤ ${oddsLabel(t.oddsBps)}`],
              ["Wallet", multLabel(t.multBps)],
              ["Harvest weight", String(t.weight)],
              ...(shown.value ? [["Value", null] as const] : []),
            ].map(([k, v]) => (
              <div key={k} className="flex flex-col gap-1.5 bg-surface p-4">
                <dt className="label">{k}</dt>
                <dd className="text-fg">{v ?? <Hype wei={BigInt(shown.value!)} decimals={4} />}</dd>
              </div>
            ))}
          </dl>
          {shown.id && (
            <div className="flex items-center gap-5 border-t border-line pt-5">
              <DownloadPfp id={BigInt(shown.id)} />
              <a href={`/api/card/${shown.id}`} target="_blank" rel="noopener noreferrer" className="link-action">
                card ↗
              </a>
            </div>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  );
}

/**
 * The procession: two rows of Shade tiles drifting in opposite directions. Scrolling speeds them
 * up and reverses them with the scroll direction; hovering a row eases it to a stop so a tile can
 * be tilted and opened. Static grid under reduced motion.
 */
export function Procession() {
  const { items, live } = useItems();
  const [open, setOpen] = useState<Item | null>(null);
  const [still, setStill] = useState(false);
  const section = useRef<HTMLDivElement>(null);
  const tracks = useRef<Array<HTMLDivElement | null>>([]);

  const rows = useMemo(() => {
    const a = items.filter((_, i) => i % 2 === 0);
    const b = items.filter((_, i) => i % 2 === 1).reverse();
    const fill = (r: Item[]) => (r.length < 8 ? [...r, ...r] : r);
    return [fill(a), fill(b)];
  }, [items]);

  useEffect(() => setStill(prefersReducedMotion()), []);

  useEffect(() => {
    if (still) return;
    const root = section.current;
    if (!root) return;
    const state = rows.map(() => ({ x: 0, w: 0, hover: 0, hoverTarget: 0 }));
    const measure = () => {
      tracks.current.forEach((t, i) => {
        if (t) state[i].w = t.scrollWidth / 2;
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    tracks.current.forEach((t) => t && ro.observe(t));
    const enter = (i: number) => () => (state[i].hoverTarget = 1);
    const leave = (i: number) => () => (state[i].hoverTarget = 0);
    const offs = tracks.current.map((t, i) => {
      if (!t) return () => {};
      const e = enter(i);
      const l = leave(i);
      t.addEventListener("pointerenter", e);
      t.addEventListener("pointerleave", l);
      t.addEventListener("focusin", e);
      t.addEventListener("focusout", l);
      return () => {
        t.removeEventListener("pointerenter", e);
        t.removeEventListener("pointerleave", l);
        t.removeEventListener("focusin", e);
        t.removeEventListener("focusout", l);
      };
    });
    let raf = 0;
    let last = 0;
    let boost = 0;
    let sign = 1;
    const BASE = 34; // px per second
    const loop = (now: number) => {
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      const l = getLenis();
      const v = l ? l.velocity : 0;
      if (Math.abs(v) > 0.3) sign = v > 0 ? 1 : -1;
      boost += (Math.min(Math.abs(v) * 42, 900) - boost) * Math.min(1, dt * 6);
      state.forEach((s, i) => {
        s.hover += (s.hoverTarget - s.hover) * Math.min(1, dt * 5);
        const dir = i === 0 ? -1 : 1;
        const speed = (BASE + boost) * (1 - s.hover * 0.94) * sign * dir;
        if (!s.w) return;
        s.x = (((s.x + speed * dt) % s.w) + s.w) % s.w;
        const t = tracks.current[i];
        if (t) t.style.transform = `translate3d(${-s.x.toFixed(2)}px,0,0)`;
      });
      raf = requestAnimationFrame(loop);
    };
    // Start row B offset so the rows never line up.
    state[1].x = 120;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !raf) {
        last = 0;
        raf = requestAnimationFrame(loop);
      } else if (!e.isIntersecting && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    });
    io.observe(root);
    return () => {
      io.disconnect();
      ro.disconnect();
      offs.forEach((f) => f());
      cancelAnimationFrame(raf);
    };
  }, [rows, still]);

  return (
    <div ref={section} className="relative">
      {still ? (
        <ul className="mx-auto grid max-w-page grid-cols-2 gap-3 px-4 sm:grid-cols-3 sm:px-6 lg:grid-cols-6" aria-label={live ? "Most valuable Shades" : "Sample Shades"}>
          {items.slice(0, 12).map((it) => (
            <li key={it.key} className="[&>button]:w-full">
              <Tile item={it} onOpen={setOpen} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="marquee-mask flex flex-col gap-4 overflow-hidden py-6 sm:gap-5" aria-label={live ? "Most valuable Shades" : "Sample Shades"} role="list">
          {rows.map((row, r) => (
            <div key={r} ref={(el) => void (tracks.current[r] = el)} className="flex w-max gap-4 will-change-transform sm:gap-5" style={{ "--row": r } as CSSProperties}>
              {[0, 1].map((copy) =>
                row.map((it, i) => (
                  <div key={`${copy}-${it.key}-${i}`} role={copy ? undefined : "listitem"}>
                    <Tile item={it} onOpen={setOpen} hidden={copy === 1} />
                  </div>
                )),
              )}
            </div>
          ))}
        </div>
      )}
      <Drawer item={open} onClose={() => setOpen(null)} />
    </div>
  );
}
