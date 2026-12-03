import type Lenis from "lenis";

/** True when the visitor asked for reduced motion (or we are not in a browser). */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** True on a device with a fine pointer that can hover (desktop). */
export function finePointer(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

// The one Lenis instance, shared so scroll-driven components (ScrollTrigger, the procession)
// can read velocity and pause it for overlays.
let lenis: Lenis | null = null;
const listeners = new Set<(l: Lenis | null) => void>();

export function setLenis(l: Lenis | null) {
  lenis = l;
  listeners.forEach((fn) => fn(l));
}

export function getLenis(): Lenis | null {
  return lenis;
}

/** Calls `fn` with the Lenis instance now and whenever it changes. Returns an unsubscribe. */
export function onLenis(fn: (l: Lenis | null) => void): () => void {
  listeners.add(fn);
  fn(lenis);
  return () => listeners.delete(fn);
}

/** Expo-out easing, the house curve: fast start, long precise settle. */
export const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/·#◈";

/**
 * Decode effect: every text node under `el` cycles through random glyphs and resolves left to
 * right into its real text. The original text is always restored exactly.
 */
export function decodeText(el: HTMLElement, duration = 700): () => void {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes: Array<{ node: Text; text: string }> = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n as Text;
    if (t.nodeValue && t.nodeValue.trim()) nodes.push({ node: t, text: t.nodeValue });
  }
  if (!nodes.length) return () => {};
  const total = nodes.reduce((s, n) => s + n.text.length, 0);
  const start = performance.now();
  let raf = 0;
  const frame = (now: number) => {
    const p = Math.min(1, (now - start) / duration);
    const resolved = Math.floor(easeOutExpo(p) * total);
    let offset = 0;
    for (const { node, text } of nodes) {
      let out = "";
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        const k = offset + i;
        out += c === " " || k < resolved ? c : k < resolved + 10 ? GLYPHS[(Math.random() * GLYPHS.length) | 0] : " ";
      }
      node.nodeValue = out;
      offset += text.length;
    }
    if (p < 1) raf = requestAnimationFrame(frame);
    else nodes.forEach(({ node, text }) => (node.nodeValue = text));
  };
  raf = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(raf);
    nodes.forEach(({ node, text }) => (node.nodeValue = text));
  };
}

/** A critically damped spring step toward `target` (semi-implicit Euler). */
export function springStep(
  s: { x: number; v: number },
  target: number,
  dt: number,
  stiffness = 170,
  damping = 22,
): void {
  const a = stiffness * (target - s.x) - damping * s.v;
  s.v += a * dt;
  s.x += s.v * dt;
}
