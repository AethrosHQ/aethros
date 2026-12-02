// Deterministic builder for the AETHROS Shade layers.
//
//   node art/build-layers.mjs
//
// Every layer is drawn in code on a 48x48 grid from a fixed palette, using
// pixel-exact primitives (rects, ellipses tested at pixel centres, Bresenham
// lines, ordered dithering) and small hand-authored pixel maps. No randomness:
// running this twice produces byte-identical PNGs in web/public/layers/ and an
// identical art/manifest.json.
//
// All layers share one bust template (see "Template" below): head centred on
// the x = 24 axis, neck below it, shoulders across the lower third and a wispy
// ghost tail along the bottom edge. Any combination of variants composes in
// manifest order: background, aura, body, outfit, eyes, mouth, head, item.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ART_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(ART_DIR, "..");
const OUT_DIR = join(ROOT, "web", "public", "layers");
const S = 48;

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------

const HEX = {
  // deep navy
  ink: "04060d", n0: "070b18", n1: "0b1226", n2: "111b38", n3: "18264c", n4: "213463", n5: "2d4680", n6: "3d5c9e",
  // ghost teal
  t0: "0a3a40", t1: "13606a", t2: "1f8f92", t3: "3cc2b8", t4: "7ee8da", t5: "c8fff5",
  // gold
  g0: "3d2604", g1: "6e4710", g2: "a8701a", g3: "d9a23a", g4: "f2cc6a", g5: "fff0b8",
  // white-cyan aether (aura tiers 3-4, aether sky)
  a0: "7fd8ff", a1: "b8ecff", a2: "e6fbff", a3: "ffffff",
  // violet
  v0: "24123f", v1: "46287a", v2: "6c4bb4", v3: "9a7be0", v4: "c9b6ff", v5: "ece4ff",
  // ash
  s0: "1e2027", s1: "3c3f4a", s2: "646875", s3: "9196a2", s4: "c3c7d0", s5: "eceef2",
  // liquidation red
  r0: "360910", r1: "7a1620", r2: "b52a35", r3: "e5525a", r4: "ff9a94",
  // candle green
  e0: "0c2a1c", e1: "145236", e2: "1f7a4a", e3: "36c275", e4: "8ff0b4",
  // wood and parchment
  w0: "2e1a0c", w1: "5a3418", w2: "8a5428", w3: "b8803e", p0: "8c7a56", p1: "c4ae7e", p2: "e8d8ac", p3: "fbf1d4",
  // linen
  c0: "7a7260", c1: "b4ab92", c2: "ddd4bc", c3: "f6f0e0",
  // glitch magenta and trading-pit blue
  m1: "c22a8c", m2: "ff4fd0", b1: "1c3c8c", b2: "2f5fd0", b3: "5b8cf0",
};

const PAL = Object.fromEntries(
  Object.entries(HEX).map(([k, h]) => [k, [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))]),
);

/** Palette colour with optional alpha (0-255). */
const C = (key, alpha = 255) => {
  const rgb = PAL[key];
  if (!rgb) throw new Error(`unknown palette key ${key}`);
  return [rgb[0], rgb[1], rgb[2], alpha];
};

// ---------------------------------------------------------------------------
// Canvas and primitives
// ---------------------------------------------------------------------------

class Canvas {
  constructor() {
    this.d = new Uint8Array(S * S * 4);
  }
  inside(x, y) {
    return x >= 0 && y >= 0 && x < S && y < S;
  }
  /** Source-over paint of one pixel. `c` is a palette key or an [r,g,b,a] array. */
  px(x, y, c) {
    if (c == null || !this.inside(x, y)) return;
    const [r, g, b, a] = typeof c === "string" ? C(c) : c;
    if (a === 0) return;
    const i = (y * S + x) * 4;
    if (a === 255 || this.d[i + 3] === 0) {
      this.d.set([r, g, b, a], i);
      return;
    }
    // integer src-over so results are exact and repeatable
    const da = this.d[i + 3];
    const oa = a + Math.round((da * (255 - a)) / 255);
    for (let k = 0; k < 3; k++) {
      const src = [r, g, b][k];
      const dst = this.d[i + k];
      this.d[i + k] = Math.round((src * a + (dst * da * (255 - a)) / 255) / oa);
    }
    this.d[i + 3] = oa;
  }
  erase(x, y) {
    if (!this.inside(x, y)) return;
    this.d.fill(0, (y * S + x) * 4, (y * S + x) * 4 + 4);
  }
  alpha(x, y) {
    return this.inside(x, y) ? this.d[(y * S + x) * 4 + 3] : 0;
  }
  rect(x0, y0, x1, y1, c) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.px(x, y, c);
  }
  /** Every pixel where fn(x, y) returns a colour. */
  fill(fn) {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) this.px(x, y, fn(x, y));
  }
  line(x0, y0, x1, y1, c) {
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.px(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  /**
   * Pixel map: rows of characters, '.' or ' ' = skip, other chars looked up in key.
   * With mirror = true the map is also painted mirrored across the x = 24 axis.
   */
  map(x0, y0, rows, key, { mirror = false, flip = false } = {}) {
    rows.forEach((row, dy) => {
      [...row].forEach((ch, dx) => {
        if (ch === "." || ch === " ") return;
        const c = key[ch];
        if (c === undefined) throw new Error(`pixel map char '${ch}' has no colour`);
        const x = flip ? x0 + row.length - 1 - dx : x0 + dx;
        this.px(x, y0 + dy, c);
        if (mirror) this.px(S - 1 - x, y0 + dy, c);
      });
    });
  }
}

/** Pixel-centre test against an axis-aligned ellipse. */
const inEll = (x, y, cx, cy, rx, ry) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1;

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];
/** Ordered dither: true for a fraction t (0..1) of pixels. */
const dith = (x, y, t) => (BAYER[y & 3][x & 3] + 0.5) / 16 < t;
/** Pick between two colours for a gradient position t (0 = a, 1 = b). */
const grad = (x, y, t, a, b) => (dith(x, y, Math.min(1, Math.max(0, t))) ? b : a);

/** Small integer hash for deterministic scatter. */
const hash = (x, y, s = 0) => {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
};

// ---------------------------------------------------------------------------
// Template: the shared bust silhouette
// ---------------------------------------------------------------------------

const AXIS = 24; // symmetry axis between pixel columns 23 and 24
const HEAD = { cx: AXIS, cy: 18, rx: 10, ry: 11 }; // x 14..33, y 7..28
const inHead = (x, y) => inEll(x, y, HEAD.cx, HEAD.cy, HEAD.rx, HEAD.ry);
const SHOULDER_TOP = 30;
const HEM = 45; // outfits stop here; ghost wisps show below

/** Bottom edge of the ghost: uneven tails that trail off toward the frame. */
const TAIL_LEN = [2, 2, 1, 0, 1, 2, 2, 1, 0, 2, 2, 2, 1, 0, 1, 2, 1, 0, 1, 2];
const tailEnd = (x) => {
  const i = (x < AXIS ? AXIS - 1 - x : x - AXIS) % TAIL_LEN.length;
  return HEM + 1 + TAIL_LEN[i];
};

/** Top edge of the shoulders: trapezius slope from the neck, rounding into the arms. */
const shoulderTop = (dx) => {
  if (dx <= 4) return SHOULDER_TOP;
  if (dx <= 15) return SHOULDER_TOP + (dx - 4) * 0.3;
  const u = Math.min(1, (dx - 15) / 4.5);
  return SHOULDER_TOP + 3.3 + (1 - Math.sqrt(1 - u * u)) * 4.5;
};

const inTorso = (x, y) => {
  const dx = Math.abs(x + 0.5 - AXIS);
  if (y >= tailEnd(x) || dx > 19.5) return false;
  return y + 0.5 >= shoulderTop(dx);
};
const inNeck = (x, y) => x >= 20 && x <= 27 && y >= 26 && y <= 32;
const inSil = (x, y) => x >= 0 && y >= 0 && x < S && y < S && (inHead(x, y) || inNeck(x, y) || inTorso(x, y));

/** Distance (in 4-steps) from outside the silhouette, 0 outside. */
const SIL_DIST = (() => {
  const d = new Int16Array(S * S);
  const q = [];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (!inSil(x, y)) continue;
    const edge = !inSil(x - 1, y) || !inSil(x + 1, y) || !inSil(x, y - 1) || !inSil(x, y + 1);
    if (edge) { d[y * S + x] = 1; q.push([x, y]); }
  }
  for (let i = 0; i < q.length; i++) {
    const [x, y] = q[i];
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (!inSil(nx, ny) || d[ny * S + nx]) continue;
      d[ny * S + nx] = d[y * S + x] + 1;
      q.push([nx, ny]);
    }
  }
  return d;
})();
const sd = (x, y) => (x >= 0 && y >= 0 && x < S && y < S ? SIL_DIST[y * S + x] : 0);

/** Euclidean distance from the silhouette for pixels outside it (0 inside). */
const OUT_DIST = (() => {
  const pts = [];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (inSil(x, y)) pts.push([x, y]);
  const d = new Float64Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (inSil(x, y)) continue;
    let best = Infinity;
    for (const [px, py] of pts) best = Math.min(best, (px - x) ** 2 + (py - y) ** 2);
    d[y * S + x] = Math.sqrt(best);
  }
  return d;
})();
const od = (x, y) => OUT_DIST[y * S + x];

/** True when the light (from the upper left) hits this edge pixel. */
const litEdge = (x, y, reach = 2) => !inSil(x - reach, y) || !inSil(x, y - reach) || !inSil(x - reach + 1, y - reach + 1);

// ---------------------------------------------------------------------------
// Background (opaque)
// ---------------------------------------------------------------------------

function stars(cv, list) {
  for (const [x, y, k] of list) cv.px(x, y, k);
}

function bgElysianFields() {
  const cv = new Canvas();
  cv.fill((x, y) => {
    const t = Math.min(1, y / 33);
    return t < 0.5 ? grad(x, y, t * 2, "n1", "n2") : grad(x, y, (t - 0.5) * 2, "n2", "n3");
  });
  stars(cv, [[3, 3, "s4"], [11, 2, "a1"], [19, 5, "s3"], [30, 2, "s3"], [38, 6, "a1"], [44, 3, "s4"], [6, 13, "s3"], [43, 14, "s3"], [35, 11, "s2"], [15, 10, "s2"]]);
  // pale moon of the blessed
  cv.fill((x, y) => (inEll(x, y, 40.5, 9.5, 4, 4) ? (inEll(x, y, 42, 8.5, 3.4, 3.6) ? "p3" : "p2") : null));
  cv.px(39, 10, "p1"); cv.px(41, 12, "p1");
  // rolling hills
  const far = (x) => 31 + Math.round(2 * Math.sin((x + 4) / 6) + Math.sin(x / 2.7));
  const near = (x) => 36 + Math.round(2 * Math.cos((x - 6) / 7));
  cv.fill((x, y) => {
    if (y >= near(x)) return grad(x, y, (y - 36) / 11, "e1", "e0");
    if (y >= far(x)) return y === far(x) ? "t1" : grad(x, y, (y - 30) / 8, "t0", "e0");
    return null;
  });
  for (let x = 0; x < S; x++) if (hash(x, 3) % 3 === 0) cv.px(x, near(x) - 1, "e1");
  // asphodel flowers
  for (const [x, y] of [[3, 40], [8, 44], [12, 39], [2, 45], [44, 40], [39, 44], [35, 39], [45, 46], [6, 37], [41, 37]]) {
    cv.px(x, y + 1, "e2");
    cv.px(x - 1, y, "c2"); cv.px(x + 1, y, "c2"); cv.px(x, y - 1, "c3");
    cv.px(x, y, "g4");
  }
  return cv;
}

function bgRiverLethe() {
  const cv = new Canvas();
  cv.fill((x, y) => (y < 24 ? grad(x, y, y / 24, "n0", "n2") : null));
  stars(cv, [[4, 2, "s3"], [13, 4, "a1"], [27, 1, "s2"], [36, 5, "s4"], [45, 2, "a1"], [20, 9, "s2"], [41, 12, "s2"], [8, 11, "s3"]]);
  // mist over the far bank
  cv.fill((x, y) => (y >= 16 && y < 22 && dith(x, y, 0.35 - Math.abs(y - 19) * 0.1) ? "n4" : null));
  // far bank with cypresses
  const bank = (x) => 21 + Math.round(Math.sin(x / 4) * 1.2);
  cv.fill((x, y) => (y >= bank(x) && y < 25 ? "n0" : null));
  for (const [cx, h] of [[3, 9], [7, 6], [40, 8], [44, 11], [36, 5]]) {
    for (let k = 0; k < h; k++) {
      const half = Math.floor((k + 1) / 3);
      cv.rect(cx - half, 21 - h + k, cx + half, 21 - h + k, "ink");
    }
  }
  // the river of forgetting
  cv.fill((x, y) => {
    if (y < 25) return null;
    const t = (y - 25) / 22;
    const base = t < 0.5 ? grad(x, y, t * 2, "n2", "n3") : grad(x, y, (t - 0.5) * 2, "n3", "n4");
    const h = hash(Math.floor((x + y * 3) / 3), y, 7) % 9;
    if (h === 0) return y > 36 ? "n6" : "n5";
    if (h === 1 && y > 30) return "n5";
    return base;
  });
  cv.rect(0, 25, 47, 25, "n1");
  // drifting lantern-light reflections
  for (const [x, y] of [[6, 31], [7, 33], [5, 35], [42, 29], [41, 32], [43, 36]]) cv.px(x, y, "a0");
  // the ferryman's skiff, far off
  cv.rect(3, 27, 10, 27, "ink");
  cv.rect(4, 28, 9, 28, "ink");
  cv.line(8, 22, 8, 26, "w1");
  cv.px(8, 21, "g4");
  return cv;
}

function bgTradingFloor() {
  const cv = new Canvas();
  cv.fill((x, y) => (y < 38 ? grad(x, y, y / 38, "n1", "n3") : null));
  // shattered ticker board
  cv.rect(1, 2, 46, 9, "ink");
  cv.rect(1, 1, 46, 1, "s1");
  cv.rect(1, 10, 46, 10, "s1");
  for (let x = 2; x <= 45; x++) {
    for (let y = 3; y <= 8; y++) {
      const word = Math.floor(x / 6);
      const down = (word + Math.floor(y / 4)) % 3 !== 1;
      if ((y === 4 || y === 7) && hash(x, y, 2) % 4 !== 0 && x % 6 !== 0) cv.px(x, y, down ? "r2" : "e3");
    }
  }
  // broken corner of the board
  for (let y = 1; y <= 10; y++) for (let x = 46 - (10 - y) % 4 - Math.max(0, y - 3); x <= 46; x++) cv.px(x, y, grad(x, y, y / 38, "n1", "n3"));
  // crashing candles on the wall
  const candles = [[3, 13, 4], [7, 15, 5], [11, 19, 4], [35, 22, 4], [39, 25, 5], [43, 29, 4]];
  for (const [x, y, h] of candles) {
    cv.line(x + 1, y - 2, x + 1, y + h + 1, "r1");
    cv.rect(x, y, x + 2, y + h, "r2");
    cv.rect(x, y, x, y + h, "r3");
  }
  // broken columns
  for (const [x0, top] of [[0, 18], [43, 22]]) {
    cv.rect(x0, top, x0 + 4, 39, "s2");
    cv.rect(x0 + 1, top, x0 + 1, 39, "s3");
    cv.rect(x0 + 3, top, x0 + 3, 39, "s1");
    for (let x = x0; x <= x0 + 4; x++) for (let k = 0; k < 2 + (hash(x, top) % 3); k++) cv.px(x, top + k - 1, k === 0 ? null : "s4");
    for (let x = x0; x <= x0 + 4; x++) if (hash(x, top, 5) % 2) cv.erase(x, top);
    for (let x = x0; x <= x0 + 4; x++) if (!cv.alpha(x, top)) cv.px(x, top, grad(x, top, top / 38, "n1", "n3"));
  }
  // checkered exchange floor
  cv.fill((x, y) => {
    if (y < 38) return null;
    const row = y - 38;
    const w = 3 + Math.floor(row / 3);
    const cell = (Math.floor((x - AXIS + 100 * w) / w) + Math.floor(row / 3)) & 1;
    return cell ? "n4" : "n2";
  });
  cv.rect(0, 38, 47, 38, "n5");
  // scattered order slips
  for (const [x, y] of [[4, 43], [9, 46], [38, 42], [44, 45], [31, 47]]) { cv.px(x, y, "p2"); cv.px(x + 1, y, "p1"); }
  return cv;
}

function bgGoldenTemple() {
  const cv = new Canvas();
  cv.fill((x, y) => grad(x, y, y / 47, "n1", "n2"));
  stars(cv, [[2, 2, "s3"], [45, 3, "s3"], [8, 1, "a1"], [39, 1, "a1"]]);
  // pediment
  cv.fill((x, y) => {
    const dx = Math.abs(x + 0.5 - AXIS);
    const top = 3 + dx * 0.36;
    if (y < 3 || y > 11 || y < top) return null;
    if (y < top + 1) return "g3";
    if (y === 11) return "g2";
    return grad(x, y, 0.35, "g1", "g2");
  });
  // architrave and frieze
  cv.rect(1, 12, 46, 12, "g4");
  cv.rect(1, 13, 46, 14, "g2");
  for (let x = 2; x < 46; x += 4) { cv.px(x, 13, "g1"); cv.px(x + 1, 13, "g1"); }
  cv.rect(1, 15, 46, 15, "g1");
  // inner sanctum glow between the columns
  cv.fill((x, y) => (y >= 16 && y <= 39 ? grad(x, y, (y - 16) / 30, "n0", "g0") : null));
  // columns (mirrored pairs)
  for (const x0 of [3, 11, 19]) {
    for (const xs of [x0, S - 1 - x0 - 3]) {
      cv.rect(xs - 1, 16, xs + 4, 17, "g3");
      cv.rect(xs, 18, xs + 3, 38, "g2");
      cv.rect(xs, 18, xs, 38, "g3");
      cv.rect(xs + 1, 18, xs + 1, 38, "g4");
      cv.rect(xs + 3, 18, xs + 3, 38, "g1");
      cv.rect(xs - 1, 39, xs + 4, 39, "g3");
    }
  }
  // stylobate steps
  cv.fill((x, y) => {
    if (y < 40) return null;
    const step = Math.floor((y - 40) / 3);
    const yy = (y - 40) % 3;
    if (yy === 0) return step === 0 ? "g4" : "g3";
    return grad(x, y, 0.3 + step * 0.2, "g2", "g1");
  });
  return cv;
}

function bgAetherSky() {
  const cv = new Canvas();
  cv.fill((x, y) => {
    const t = y / 47;
    if (t < 0.25) return grad(x, y, t / 0.25, "a2", "a1");
    if (t < 0.5) return grad(x, y, (t - 0.25) / 0.25, "a1", "a0");
    if (t < 0.75) return grad(x, y, (t - 0.5) / 0.25, "a0", "n6");
    return grad(x, y, (t - 0.75) / 0.25, "n6", "n5");
  });
  // shafts of light from above
  cv.fill((x, y) => {
    const band = (x + y * 0.5) % 12;
    return band < 2 && y < 30 && dith(x, y, 0.5 - y / 60) ? "a3" : null;
  });
  // clouds rising past
  const clouds = [[7, 34, 7, 3], [3, 39, 6, 3], [41, 31, 7, 3], [45, 37, 5, 3], [12, 44, 6, 3], [37, 45, 7, 3]];
  for (const [cx, cy, rx, ry] of clouds) {
    cv.fill((x, y) => (inEll(x, y, cx, cy, rx, ry) ? (inEll(x, y, cx - 1, cy - 1, rx - 1, ry - 1) ? "a3" : "a1") : null));
  }
  for (const [cx, cy, rx, ry] of clouds) {
    cv.fill((x, y) => (inEll(x, y, cx, cy, rx, ry) && y >= cy + 1 && !inEll(x, y, cx, cy - 1, rx, ry) ? "a0" : null));
  }
  return cv;
}

function bgGlitchVoid() {
  const cv = new Canvas();
  cv.fill((x, y) => (y % 2 ? "n0" : grad(x, y, y / 47, "ink", "n1")));
  // perspective grid sinking into the void
  cv.fill((x, y) => {
    if (y < 34) return null;
    const row = y - 34;
    if ([0, 2, 5, 9].includes(row)) return "n3";
    const v = (x + 0.5 - AXIS) / (row + 4);
    return Math.abs(v - Math.round(v)) < 0.12 ? "n3" : null;
  });
  // torn scanline bars
  const bars = [
    [0, 4, 13, 1, "m1"], [30, 6, 18, 1, "t2"], [2, 11, 7, 2, "a0"], [36, 15, 12, 1, "m2"],
    [0, 21, 10, 1, "t3"], [39, 24, 9, 2, "m1"], [5, 28, 4, 1, "m2"], [41, 40, 7, 1, "t3"],
    [0, 43, 6, 1, "m1"], [18, 2, 9, 1, "n4"], [24, 9, 6, 1, "n4"],
  ];
  for (const [x, y, w, h, k] of bars) cv.rect(x, y, x + w - 1, y + h - 1, k);
  // split-channel ghosts of the bars
  for (const [x, y, w, , k] of bars) if (k === "m1" || k === "t2") cv.rect(x + 2, y + 1, Math.min(47, x + w), y + 1, k === "m1" ? "t1" : "v1");
  // dead pixels
  for (let i = 0; i < 26; i++) {
    const x = hash(i, 1, 9) % S, y = hash(i, 2, 9) % S;
    cv.px(x, y, ["m2", "a1", "t4", "s3"][i % 4]);
  }
  return cv;
}

// ---------------------------------------------------------------------------
// Aura (index = tier). Drawn under the body, glows around the silhouette.
// ---------------------------------------------------------------------------

function glow(cv, rings) {
  cv.fill((x, y) => {
    const d = od(x, y);
    if (d === 0) return null;
    for (const [r, k, a] of rings) if (d <= r) return C(k, a);
    return null;
  });
}

function sparkle(cv, x, y, core, arm, big = false) {
  cv.px(x, y, core);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) cv.px(x + dx, y + dy, arm);
  if (big) for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) cv.px(x + dx, y + dy, C("a1", 110));
}

function motes(cv, list, k, a) {
  for (const [x, y, n] of list) {
    cv.px(x, y, C(k, a));
    if (n) cv.px(x, y + 1, C(k, Math.round(a * 0.5)));
  }
}

const auraNone = () => new Canvas();

function auraFaint() {
  const cv = new Canvas();
  glow(cv, [[1.5, "t3", 80]]);
  motes(cv, [[9, 27, 1], [38, 22, 1], [5, 37, 0], [43, 34, 1], [13, 18, 0], [35, 13, 0]], "t4", 150);
  return cv;
}

function auraGlow() {
  const cv = new Canvas();
  glow(cv, [[1.5, "t4", 150], [2.5, "t3", 100], [3.5, "t3", 50]]);
  motes(cv, [[8, 26, 1], [39, 21, 1], [4, 35, 1], [44, 33, 1], [11, 15, 0], [36, 10, 1], [7, 20, 0], [41, 27, 0], [17, 4, 1], [30, 3, 0]], "t5", 190);
  return cv;
}

function auraAether() {
  const cv = new Canvas();
  // rising columns of light
  cv.fill((x, y) => {
    const col = [6, 10, 37, 41].includes(x);
    return col && y < 34 ? C("a1", Math.round(30 + (34 - y) * 1.5)) : null;
  });
  glow(cv, [[1.5, "a3", 215], [2.5, "a2", 160], [3.5, "a1", 105], [4.5, "a0", 55]]);
  sparkle(cv, 6, 12, "a3", C("a1", 170));
  sparkle(cv, 41, 8, "a3", C("a1", 170));
  sparkle(cv, 4, 30, "a3", C("a0", 150));
  sparkle(cv, 44, 27, "a3", C("a0", 150));
  motes(cv, [[12, 5, 1], [35, 4, 1], [9, 22, 0], [39, 19, 0]], "a3", 200);
  return cv;
}

function auraRadiant() {
  const cv = new Canvas();
  // rays bursting from behind the head
  cv.fill((x, y) => {
    const ang = Math.atan2(y + 0.5 - 17, x + 0.5 - AXIS);
    const r = Math.hypot(y + 0.5 - 17, x + 0.5 - AXIS);
    const spoke = Math.abs(((ang / (Math.PI / 8)) % 1 + 1) % 1 - 0.5) > 0.38;
    return spoke && r > 12 && y < 40 ? C("a1", Math.max(30, Math.round(120 - r * 3))) : null;
  });
  // halo ring
  cv.fill((x, y) => {
    const r = Math.hypot(x + 0.5 - AXIS, (y + 0.5 - 17) * 1.08);
    return r >= 13 && r < 14 ? C("a2", 210) : r >= 14 && r < 15 ? C("a0", 90) : null;
  });
  glow(cv, [[1.5, "a3", 240], [2.5, "a3", 190], [3.5, "a2", 140], [5, "a1", 90], [6.5, "a0", 45]]);
  sparkle(cv, 5, 10, "a3", C("g4", 220), true);
  sparkle(cv, 42, 6, "a3", C("g4", 220), true);
  sparkle(cv, 3, 31, "a3", C("a1", 200));
  sparkle(cv, 44, 25, "a3", C("a1", 200));
  sparkle(cv, 24, 2, "a3", C("g4", 200));
  motes(cv, [[11, 3, 1], [36, 2, 1], [8, 20, 0], [40, 17, 0], [2, 20, 1], [46, 14, 1]], "g4", 220);
  return cv;
}

// ---------------------------------------------------------------------------
// Body (the Shade itself). Same silhouette, five ghost palettes.
// ---------------------------------------------------------------------------

const BODY_TONES = [
  { o: "t0", c: "t1", m: "t2", b: "t3", l: "t4", r: "t5" }, // Teal
  { o: "v0", c: "v1", m: "v2", b: "v3", l: "v4", r: "v5" }, // Violet
  { o: "s0", c: "s1", m: "s2", b: "s3", l: "s4", r: "s5" }, // Ash
  { o: "g0", c: "g1", m: "g2", b: "g3", l: "g4", r: "g5" }, // Gold
  { o: "r0", c: "r0", m: "r1", b: "r2", l: "r3", r: "r4" }, // Liquidated Red
];

function body(index) {
  const t = BODY_TONES[index];
  const cv = new Canvas();
  cv.fill((x, y) => {
    if (!inSil(x, y)) return null;
    const d = sd(x, y);
    // wispy tail: thins out into the dark
    // wispy tail below the hem: fades out (real alpha) toward the frame edge
    if (y > HEM) {
      const k = !inSil(x - 1, y) ? t.l : t.b;
      return y === HEM + 1 ? C(k, 210) : C(t.m, 130);
    }
    if (d === 1) return t.o;
    if (d === 2) return litEdge(x, y) ? t.r : t.l;
    // under-chin shadow on the neck
    if (inNeck(x, y) && !inHead(x, y) && y <= 30) return y === 27 || y === 28 ? t.m : t.b;
    // torso fades darker toward the tail
    if (y >= SHOULDER_TOP && !inHead(x, y)) {
      if (y >= 40) return grad(x, y, (y - 40) / 5, t.b, t.m);
      return d >= 5 ? grad(x, y, (d - 4) / 6, t.b, t.m) : t.b;
    }
    // head: soft inner glow, brighter crown
    if (inHead(x, y)) {
      if (d === 3 && litEdge(x, y, 3)) return t.l;
      if (y >= 24 && d >= 3) return grad(x, y, (y - 23) / 6, t.b, t.m);
      return t.b;
    }
    return t.b;
  });
  // crown highlight
  for (const [x, y] of [[18, 10], [19, 9], [20, 9]]) cv.px(x, y, t.r);
  if (index === 3) {
    // gold shade: glints
    for (const [x, y] of [[30, 12], [12, 36], [35, 34]]) cv.px(x, y, "g5");
  }
  if (index === 4) {
    // liquidated: a crack down the head and drips
    for (const [x, y] of [[29, 9], [29, 10], [30, 11], [30, 12], [29, 13], [30, 14]]) cv.px(x, y, "r0");
    for (const [x, y] of [[16, 26], [16, 27], [31, 26]]) cv.px(x, y, "r1");
  }
  return cv;
}

// ---------------------------------------------------------------------------
// Outfit
// ---------------------------------------------------------------------------

/** Torso area that clothes may cover, with a hem near HEM. */
const clothable = (x, y, hem = HEM) => inSil(x, y) && y >= 29 && !inHead(x, y) && y <= hem;
/** Round collar opening around the neck. */
const neckOpen = (x, y, r = 4.5, depth = 33) => y < depth && Math.abs(x + 0.5 - AXIS) < r;

/** Paint cloth shading: outline on the silhouette edge, lit rim, base. */
function cloth(cv, test, tones, extra = () => null) {
  cv.fill((x, y) => {
    if (!test(x, y)) return null;
    const e = extra(x, y);
    if (e === "hole") return null;
    if (e) return e;
    const d = sd(x, y);
    const edgeBelow = !test(x, y + 1);
    if (d === 1 || edgeBelow) return tones.o;
    if (d === 2) return litEdge(x, y) ? tones.l : tones.b;
    return tones.b;
  });
}

function outfitToga() {
  const cv = new Canvas();
  // draped over the right shoulder (viewer's left stays bare)
  const hem = (x) => HEM - (x % 5 === 0 ? 1 : 0);
  const covered = (x, y) => clothable(x, y, hem(x)) && x + 0.5 >= 27 - (y - 30) * 1.7 && !neckOpen(x, y, 4.5, 32);
  const trim = (x, y) => covered(x, y) && !covered(x - 2, y);
  cloth(cv, covered, { o: "c0", b: "c2", l: "c3" }, (x, y) => {
    if (trim(x, y)) return !covered(x - 1, y) ? "g2" : "g4";
    // folds running parallel to the drape
    const f = x + 0.5 - (27 - (y - 30) * 1.7);
    if ((Math.abs(f - 6) < 0.9 || Math.abs(f - 12) < 0.9) && sd(x, y) > 1 && y > 32) return "c1";
    return null;
  });
  // brooch at the shoulder
  cv.rect(30, 32, 31, 33, "g4");
  cv.px(30, 32, "g5");
  cv.px(31, 33, "g2");
  return cv;
}

function outfitTornSuit() {
  const cv = new Canvas();
  const hem = (x) => HEM - (hash(x, 1) % 3 === 0 ? 1 : 0) - (x % 7 === 3 ? 1 : 0);
  const covered = (x, y) => clothable(x, y, hem(x)) && !neckOpen(x, y, 3.5, 31);
  const dx = (x) => Math.abs(x + 0.5 - AXIS);
  const tears = new Set(["11,39", "12,39", "12,40", "35,42", "36,42", "36,43", "33,38", "16,43"]);
  cloth(cv, covered, { o: "ink", b: "n3", l: "n5" }, (x, y) => {
    if (tears.has(`${x},${y}`)) return "hole";
    const v = (y - 29) * 0.62;
    if (y <= 42 && dx(x) < v) {
      // shirt and tie in the V
      if (dx(x) < 1 && y >= 31) return y === 31 ? "r3" : y % 3 === 0 ? "r1" : "r2";
      return dx(x) > v - 1 ? "c1" : "c3";
    }
    // lapels
    if (y <= 41 && dx(x) < v + 2) return dx(x) < v + 1 ? "n2" : "ink";
    return null;
  });
  // pocket square
  cv.px(31, 36, "c3"); cv.px(32, 36, "g4");
  return cv;
}

function outfitHoodie() {
  const cv = new Canvas();
  const covered = (x, y) => clothable(x, y) && !neckOpen(x, y, 3.5, 31);
  cloth(cv, covered, { o: "s0", b: "s1", l: "s2" }, (x, y) => {
    // kangaroo pocket
    if (y === 40 && x >= 18 && x <= 29) return "s0";
    if (y > 40 && (x === 18 || x === 29)) return "s0";
    return null;
  });
  // bunched hood around the neck
  cv.fill((x, y) => {
    const r = Math.hypot((x + 0.5 - AXIS) / 1.25, y + 0.5 - 28);
    if (y < 27 || y > 33 || inHead(x, y)) return null;
    if (r < 6.5 && r >= 5) return r < 5.6 ? "s2" : "s0";
    return null;
  });
  // drawstrings with gold aglets
  for (const x of [22, 25]) {
    cv.line(x, 32, x, 36, "s4");
    cv.px(x, 37, "g4");
  }
  // small teal glyph on the chest
  cv.px(32, 35, "t3"); cv.px(33, 35, "t3"); cv.px(32, 36, "t3");
  return cv;
}

function outfitHoplite() {
  const cv = new Canvas();
  const plate = (x, y) => clothable(x, y, 42) && !neckOpen(x, y, 4.5, 32);
  cloth(cv, plate, { o: "g0", b: "g3", l: "g4" }, (x, y) => {
    const dx = x + 0.5 - AXIS;
    if (y <= 33 && Math.abs(dx) < 6.5 && plate(x, y - 1) === false) return "g4"; // neck rim
    // pectorals: two lit domes with a shadowed lower edge
    for (const s of [-1, 1]) {
      const r = Math.hypot((dx - s * 4.5) / 4.2, (y + 0.5 - 34.5) / 2.6);
      if (r < 1 && y >= 36) return "g2";
      if (r < 0.6) return s < 0 ? "g5" : "g4";
    }
    if (Math.abs(dx) < 0.6 && y >= 33) return "g2"; // sternum line
    if ((y === 38 || y === 40) && Math.abs(dx) < 4) return "g2"; // abdominal ridges
    if (Math.abs(dx) > 14) return "g2";
    return null;
  });
  // linen shoulder flaps
  cv.fill((x, y) => {
    if (!plate(x, y)) return null;
    const dx = Math.abs(x + 0.5 - AXIS);
    if (dx < 11 || y > 36) return null;
    const edge = !plate(x, y - 1) || !inSil(x - 1, y) || !inSil(x + 1, y);
    if (y === 36) return "c0";
    return edge ? "c1" : dx > 15 ? "c2" : "c3";
  });
  // pteruges: hanging strips below the cuirass
  for (let x = 4; x <= 43; x++) {
    for (let y = 43; y <= HEM; y++) {
      if (!inSil(x, y)) continue;
      const k = (x + 1) % 3;
      cv.px(x, y, k === 0 ? "w0" : y === HEM ? (k === 1 ? "c1" : "w1") : k === 1 ? "c2" : "w2");
    }
  }
  return cv;
}

function outfitPitJacket() {
  const cv = new Canvas();
  const covered = (x, y) => clothable(x, y) && !neckOpen(x, y, 3.5, 31);
  const dx = (x) => Math.abs(x + 0.5 - AXIS);
  cloth(cv, covered, { o: "n1", b: "b2", l: "b3" }, (x, y) => {
    const v = (y - 29) * 0.4;
    if (dx(x) < v && y <= 38) return dx(x) > v - 1 ? "s4" : "c3";
    if (dx(x) < 1 && y > 38) return "b1";
    // gold piping
    if (y === HEM - 2) return "g3";
    return null;
  });
  // trader badge with a number
  cv.rect(13, 34, 18, 38, "p3");
  cv.rect(13, 34, 18, 34, "g3");
  for (const [x, y] of [[14, 36], [15, 36], [17, 36], [14, 37], [16, 37], [17, 37]]) cv.px(x, y, "ink");
  cv.px(31, 35, "g4"); cv.px(31, 38, "g4");
  return cv;
}

function outfitShroud() {
  const cv = new Canvas();
  const hem = (x) => HEM - 1 + (hash(x, 4) % 3) - (x % 4 === 0 ? 2 : 0);
  const covered = (x, y) => clothable(x, y, hem(x)) && !neckOpen(x, y, 3.5, 30);
  cloth(cv, covered, { o: "s1", b: "s3", l: "s4" }, (x, y) => {
    // wrapped bands
    const band = (y + (x + 0.5 - AXIS) * 0.35 + 40) % 4;
    if (band < 1 && sd(x, y) > 1) return "s2";
    if (hash(x, y, 11) % 23 === 0 && sd(x, y) > 1) return "hole";
    return null;
  });
  return cv;
}

// ---------------------------------------------------------------------------
// Eyes (left eye x 18..21, right eye x 26..29, rows 16..20)
// ---------------------------------------------------------------------------

const EYE_L = 17;
const EYE_TOP = 16;

function eyesHollowGlow() {
  const cv = new Canvas();
  cv.map(EYE_L, EYE_TOP, [".kkk.", "kkkkk", "kkwgk", "kkggk", ".kkk."], { k: "ink", w: "t5", g: "t3" }, { mirror: true });
  return cv;
}

function eyesCandles(green) {
  const cv = new Canvas();
  const key = green ? { k: "ink", w: "e4", b: "e3", s: "e2" } : { k: "ink", w: "r4", b: "r3", s: "r2" };
  // a single candle glowing in each socket, its wick trailing up (green) or down (red)
  cv.map(EYE_L, EYE_TOP, [".kwk.", "kbbsk", "kbbsk", "kbbsk", ".kwk."], key, { mirror: true });
  const wickY = green ? EYE_TOP - 1 : EYE_TOP + 5;
  cv.px(EYE_L + 2, wickY, C(key.w, 170));
  cv.px(S - 1 - EYE_L - 2, wickY, C(key.w, 170));
  return cv;
}

function eyesLaserShades() {
  const cv = new Canvas();
  // beams fired outward
  for (let x = 0; x < S; x++) {
    if (x > 14 && x < 33) continue;
    const far = x < 24 ? 14 - x : x - 33;
    cv.px(x, 17, C("r3", Math.max(60, 230 - far * 9)));
    cv.px(x, 18, C("r4", Math.max(90, 255 - far * 6)));
    cv.px(x, 19, C("r2", Math.max(50, 220 - far * 10)));
  }
  cv.map(15, 16, ["kkkkkkkkk", ".kLLLLLkk", ".kLLLLLk.", "..kLLLk.."], { k: "ink", L: "n2" }, { mirror: true });
  cv.px(17, 17, "r4"); cv.px(18, 17, "r3"); cv.px(29, 17, "r4"); cv.px(30, 17, "r3");
  return cv;
}

function eyesRekt() {
  const cv = new Canvas();
  cv.map(EYE_L, EYE_TOP, ["kk.kk", ".kkk.", "..k..", ".kkk.", "kk.kk"], { k: "ink" }, { mirror: true });
  return cv;
}

// ---------------------------------------------------------------------------
// Mouth (centred on x = 24, around y 22..28)
// ---------------------------------------------------------------------------

function mouthObol() {
  const cv = new Canvas();
  // clenched lips either side of the coin
  cv.rect(18, 25, 29, 25, "ink");
  cv.map(20, 21, [
    "..dddd..",
    ".dhhyyd.",
    "dhyyyyyd",
    "dyyoyyyd",
    "dyoooyyd",
    "dyyoyygd",
    ".dyyygd.",
    "..dddd..",
  ], { d: "g0", h: "g5", y: "g3", o: "g1", g: "g2" });
  return cv;
}

function mouthCigar() {
  const cv = new Canvas();
  cv.rect(20, 25, 25, 25, "ink");
  for (let i = 0; i < 9; i++) {
    const x = 24 + i, y = 25 + Math.floor(i / 4);
    cv.px(x, y, i === 1 || i === 2 ? "g3" : i >= 7 ? (i === 8 ? "s3" : "r3") : "w2");
    cv.px(x, y + 1, i === 1 || i === 2 ? "g1" : i >= 7 ? (i === 8 ? "s2" : "r1") : "w1");
  }
  cv.px(32, 26, "g4");
  for (const [x, y, a] of [[33, 24, 190], [34, 23, 170], [33, 22, 150], [34, 20, 120], [35, 19, 110], [35, 17, 80], [36, 16, 60]]) cv.px(x, y, C("s4", a));
  return cv;
}

function mouthMask() {
  const cv = new Canvas();
  // linen cloth over the lower face, an obol stamped on the front
  const covered = (x, y) => inHead(x, y) && y >= 21 - (Math.abs(x + 0.5 - AXIS) > 6 ? 1 : 0);
  cv.fill((x, y) => {
    if (!covered(x, y)) return null;
    if (!covered(x, y - 1) || !covered(x - 1, y) || !covered(x + 1, y) || !covered(x, y + 1)) return "c0";
    if (y === 24 || y === 26) return "c1";
    return x < AXIS - 4 ? "c3" : "c2";
  });
  for (const [x, y] of [[13, 20], [12, 19], [11, 19]]) { cv.px(x, y, "c1"); cv.px(S - 1 - x, y, "c1"); }
  cv.map(22, 22, [".dd.", "dhyd", "dyod", ".dd."], { d: "g1", h: "g5", y: "g3", o: "g2" });
  return cv;
}

function mouthGoldGrin() {
  const cv = new Canvas();
  cv.map(18, 23, [
    "k..........k",
    "kkkkkkkkkkkk",
    ".kwgwwwwgwk.",
    "..kkkkkkkk..",
    "...kkkkkk...",
  ], { k: "ink", w: "s5", g: "g4" });
  return cv;
}

function mouthWail() {
  const cv = new Canvas();
  cv.fill((x, y) => (inEll(x, y, AXIS, 25.5, 3, 3.8) ? (inEll(x, y, AXIS, 26, 2, 2.6) ? "n0" : "ink") : null));
  return cv;
}

// ---------------------------------------------------------------------------
// Head gear
// ---------------------------------------------------------------------------

function headLaurel() {
  const cv = new Canvas();
  // a gold wreath across the brow: two branches whose leaves point to the front
  const band = (x) => 10 + Math.round(((x + 0.5 - AXIS) / 10.5) ** 2 * 4);
  for (let x = 13; x < AXIS; x++) {
    const y = band(x);
    cv.px(x, y, "g2");
    cv.px(S - 1 - x, y, "g2");
  }
  for (const x of [12, 15, 18, 21]) {
    const y = band(x + 1);
    const leaf = [
      // leaf above the stem, tip toward the centre
      [x, y - 1, "g3"], [x + 1, y - 1, "g4"], [x + 1, y - 2, "g4"], [x + 2, y - 2, "g5"],
      // leaf below the stem
      [x, y + 1, "g2"], [x + 1, y + 1, "g3"], [x + 2, y + 1, "g4"],
      [x - 1, y, "g1"], [x - 1, y - 1, "g1"],
    ];
    for (const [lx, ly, k] of leaf) {
      cv.px(lx, ly, k);
      cv.px(S - 1 - lx, ly, k);
    }
  }
  // berries where the branches meet
  cv.px(23, 8, "g5"); cv.px(24, 8, "g5"); cv.px(23, 9, "g3"); cv.px(24, 9, "g3");
  return cv;
}

function headGreekHelm() {
  const cv = new Canvas();
  const shell = (x, y) => inEll(x, y, AXIS, 17.5, 11.2, 12) && y <= 28;
  const eyeSlot = (x, y) => y >= 15 && y <= 20 && x >= 16 && x <= 31 && !(x >= 23 && x <= 24 && y <= 21);
  const mouthSlot = (x, y) => y >= 21 && x >= 20 && x <= 27;
  const helm = (x, y) => shell(x, y) && !eyeSlot(x, y) && !mouthSlot(x, y);
  cv.fill((x, y) => {
    if (!helm(x, y)) return null;
    const edge = !helm(x - 1, y) || !helm(x + 1, y) || !helm(x, y - 1) || !helm(x, y + 1);
    if (edge) return "g0";
    if (y === 14) return "g1"; // brow ridge shadow
    if (y === 13) return "g4";
    const dx = x + 0.5 - AXIS;
    if (dx < -6 && y < 13) return "g4";
    if (dx > 6) return "g1";
    return dx < 0 ? "g3" : "g2";
  });
  // horsehair crest
  cv.fill((x, y) => {
    const dx = x + 0.5 - AXIS;
    if (Math.abs(dx) > 13 || y < 0) return null;
    const top = 1 + dx * dx * 0.03;
    const bot = top + 4;
    if (y < top || y > bot) return null;
    if (y < top + 1) return "r3";
    if (y > bot - 1) return "r0";
    return (x + y) % 3 === 0 ? "r1" : "r2";
  });
  cv.rect(22, 6, 25, 6, "g1");
  return cv;
}

function headHeadset() {
  const cv = new Canvas();
  // band over the crown
  cv.fill((x, y) => {
    const r = Math.hypot((x + 0.5 - AXIS) / 11.6, (y + 0.5 - 17) / 12.4);
    if (y > 15 || r < 0.9 || r > 1.06) return null;
    return r < 0.98 ? "s2" : "s0";
  });
  // ear cups
  const cup = ["kkkk", "kssk", "ksLk", "kssk", "kssk", "kssk", "kssk", "kkkk"];
  cv.map(11, 14, cup, { k: "s0", s: "s1", L: "t4" });
  cv.map(33, 14, cup, { k: "s0", s: "s1", L: "t4" }, { flip: true });
  // boom mic to the mouth corner
  cv.line(14, 21, 18, 25, "s0");
  cv.line(15, 21, 19, 25, "s1");
  cv.rect(19, 25, 20, 26, "s0");
  cv.px(20, 25, "r3");
  return cv;
}

function headBucketHat() {
  const cv = new Canvas();
  cv.fill((x, y) => {
    const dx = Math.abs(x + 0.5 - AXIS);
    const crown = y >= 3 && y <= 11 && dx <= 8.5 - (y < 5 ? (5 - y) * 1.5 : 0);
    const brim = y >= 11 && y <= 13 + (dx > 10 ? 1 : 0) && dx <= 13 - (y === 11 ? 3 : 0);
    if (!crown && !brim) return null;
    if (brim) return y === 11 ? "p2" : y >= 13 ? "w1" : "p1";
    if (y === 9 || y === 10) return "n4"; // hat band
    if (y === 3 || dx > 7.8) return "w1";
    return dx < 3 && y < 6 ? "p2" : x < AXIS ? "p1" : "p0";
  });
  cv.px(30, 9, "g4");
  return cv;
}

function headCharonHood() {
  const cv = new Canvas();
  const outer = (x, y) => {
    if (inEll(x, y, AXIS, 17.5, 12.6, 13.2) && y <= 24) return true;
    const dx = Math.abs(x + 0.5 - AXIS);
    return y > 24 && y <= 34 && dx <= 12.6 + (y - 24) * 0.55 && inEll(x, y, AXIS, 17, 18, 18.5);
  };
  const face = (x, y) => inEll(x, y, AXIS, 20.5, 8.2, 10) || (y >= 26 && Math.abs(x + 0.5 - AXIS) < 7.5 - (y - 26) * 0.4);
  const hood = (x, y) => outer(x, y) && !face(x, y);
  cv.fill((x, y) => {
    if (!hood(x, y)) return null;
    if (!outer(x - 1, y) || !outer(x + 1, y) || !outer(x, y - 1) || !outer(x, y + 1)) return "ink";
    if (face(x - 1, y) || face(x + 1, y) || face(x, y + 1) || face(x, y - 1)) return "g3";
    const dx = x + 0.5 - AXIS;
    if (dx < -7 && y < 18) return "v1";
    return grad(x, y, (y - 6) / 30, "n3", "v0");
  });
  // shadow inside the cowl
  cv.fill((x, y) => (face(x, y) && outer(x, y) && !face(x, y - 2) ? C("ink", 200) : null));
  cv.fill((x, y) => (face(x, y) && outer(x, y) && !face(x, y - 3) && face(x, y - 2) ? C("ink", 110) : null));
  return cv;
}

function headAsphodel() {
  const cv = new Canvas();
  // green vine around the brow
  for (let a = 198; a <= 270; a += 1) {
    const th = (a * Math.PI) / 180;
    const x = Math.round(AXIS - 0.5 + 10.4 * Math.cos(th));
    const y = Math.round(16.5 + 9.2 * Math.sin(th));
    cv.px(x, y, "e2");
    cv.px(S - 1 - x, y, "e2");
  }
  // star-shaped asphodel blooms
  for (const [x, y] of [[14, 13], [16, 9], [20, 7]]) {
    cv.map(x - 2, y - 2, ["..c..", ".cpc.", "cpgpc", ".cpc.", "..c.."], { c: "c3", p: "c2", g: "g4" }, { mirror: true });
  }
  cv.px(14, 16, "e3"); cv.px(33, 16, "e3"); cv.px(18, 10, "e3"); cv.px(29, 10, "e3");
  return cv;
}

// ---------------------------------------------------------------------------
// Items (held at the right shoulder, x 32..47)
// ---------------------------------------------------------------------------

function itemChartScroll() {
  const cv = new Canvas();
  // rollers
  for (const y of [25, 43]) {
    cv.rect(34, y, 45, y + 1, "w2");
    cv.rect(34, y + 1, 45, y + 1, "w1");
    cv.px(33, y, "g3"); cv.px(33, y + 1, "g2"); cv.px(46, y, "g3"); cv.px(46, y + 1, "g2");
  }
  // papyrus sheet
  cv.fill((x, y) => {
    if (x < 35 || x > 44 || y < 27 || y > 42) return null;
    if (x === 44) return "p0";
    return grad(x, y, (y - 27) / 18, "p2", "p1");
  });
  // the line goes up
  const pts = [[36, 40], [37, 38], [38, 39], [39, 36], [40, 37], [41, 33], [42, 31], [43, 29]];
  for (let i = 0; i < pts.length - 1; i++) cv.line(...pts[i], ...pts[i + 1], "e2");
  cv.px(43, 28, "e3"); cv.px(42, 28, "e3"); cv.px(43, 30, "e3");
  for (const y of [30, 34, 38]) cv.rect(36, y, 37, y, "p0");
  return cv;
}

function itemLyre() {
  const cv = new Canvas();
  cv.map(34, 22, [
    "hy.........yh",
    ".yy.......yy.",
    "..y.......y..",
    "..yoooooooy..",
    "..ys.s.s.sy..",
    ".yys.s.s.syy.",
    ".y.s.s.s.s.y.",
    "y..s.s.s.s..y",
    "y..s.s.s.s..y",
    "y..s.s.s.s..y",
    ".y.s.s.s.s.y.",
    ".yyYYYYYYYyy.",
    "..yYbYbYbYy..",
    "..oyYYYYYyo..",
    "...ooyyyoo...",
    ".....ooo.....",
  ], { h: "g5", y: "g4", o: "g1", s: "c3", Y: "g2", b: "w1" });
  // dark outline pass for legibility on any background
  const pts = [];
  for (let y = 21; y <= 38; y++) for (let x = 33; x <= 47; x++) {
    if (cv.alpha(x, y)) continue;
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const a = cv.alpha(x + dx, y + dy);
      if (!a) return false;
      const i = ((y + dy) * S + x + dx) * 4;
      return !(cv.d[i] === PAL.c3[0] && cv.d[i + 1] === PAL.c3[1]);
    });
    if (near) pts.push([x, y]);
  }
  for (const [x, y] of pts) cv.px(x, y, "g0");
  return cv;
}

function itemCrackedPhone() {
  const cv = new Canvas();
  cv.map(35, 28, [
    ".kkkkkkkk.",
    "kffffffffk",
    "kfSSSSSSfk",
    "kfSrSSSSfk",
    "kfSrrScSfk",
    "kfSSrcSSfk",
    "kfSScrSSfk",
    "kfScSSrSfk",
    "kfcSSSrrfk",
    "kfSSSSSrfk",
    "kfSSSSSSfk",
    "kfSSSSSSfk",
    "kffffffffk",
    "kfffssfffk",
    ".kkkkkkkk.",
  ], { k: "ink", f: "s1", S: "n2", r: "r3", c: "s5", s: "s2" });
  return cv;
}

function itemLabrys() {
  const cv = new Canvas();
  const rows = [
    "......kk......",
    ".....kyyk.....",
    "......bb......",
    "o.....bb.....o",
    "eo....bb....oe",
    "eSo..gbbg..oSe",
    "eSSoogbbgooSSe",
    "eSSSSgbbgSSSSe",
    "eSSSSgbbgSSSSe",
    "eSSoogbbgooSSe",
    "eSo..gbbg..oSe",
    "eo....bb....oe",
    "o.....bB.....o",
  ];
  for (let i = 0; i < 17; i++) rows.push("......bB......");
  rows.push(".....kyyk.....");
  cv.map(33, 14, rows, { k: "g1", y: "g4", b: "w2", B: "w1", o: "s1", e: "s5", S: "s3", g: "g3" });
  return cv;
}

function itemOilLamp() {
  const cv = new Canvas();
  cv.map(33, 31, [
    "...........h..",
    "..........hyh.",
    "..........yry.",
    "...........r..",
    "....kkkk...k..",
    "..kkTTTTkkkTk.",
    ".kTThhTTTTTTk.",
    "kTTTTTTTTTTk..",
    "kTTTTTTTTTk...",
    ".kttttttk.....",
    "..kkkkkk......",
  ], { h: "g5", y: "g4", r: "r3", k: "w0", T: "w3", t: "w2" });
  // flame glow
  for (const [x, y] of [[42, 31], [45, 32], [42, 34], [45, 34], [44, 30]]) cv.px(x, y, C("g4", 110));
  return cv;
}

function itemObolPouch() {
  const cv = new Canvas();
  cv.map(34, 31, [
    "....kkkk....",
    "...kBbbBk...",
    "....kgyk....",
    "...kBBBBk...",
    "..kBBBBbBk..",
    ".kBBBBBBBbk.",
    ".kBBBBBBBBk.",
    "kBBbBBBBBBBk",
    "kBBBBBBBBbBk",
    "kBBBBBBBBBBk",
    ".kbBBBBBBbk.",
    "..kkkkkkkk..",
  ], { k: "w0", B: "w2", b: "w1", g: "g2", y: "g4" });
  // spilled obols
  for (const [x, y] of [[32, 41], [45, 40], [44, 43]]) {
    cv.map(x - 1, y - 1, [".d.", "dyd", ".d."], { d: "g1", y: "g4" });
    cv.px(x - 1, y - 1, "g5");
  }
  return cv;
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

const LAYERS = {
  background: [
    ["Elysian Fields", bgElysianFields],
    ["River Lethe", bgRiverLethe],
    ["Ruined Trading Floor", bgTradingFloor],
    ["Golden Temple", bgGoldenTemple],
    ["Aether Sky", bgAetherSky],
    ["Glitch Void", bgGlitchVoid],
  ],
  aura: [
    ["None", auraNone],
    ["Faint", auraFaint],
    ["Glow", auraGlow],
    ["Aether", auraAether],
    ["Radiant", auraRadiant],
  ],
  body: [
    ["Teal", () => body(0)],
    ["Violet", () => body(1)],
    ["Ash", () => body(2)],
    ["Gold", () => body(3)],
    ["Liquidated Red", () => body(4)],
  ],
  outfit: [
    ["Toga", outfitToga],
    ["Torn Suit", outfitTornSuit],
    ["Hoodie", outfitHoodie],
    ["Hoplite Armor", outfitHoplite],
    ["Pit Jacket", outfitPitJacket],
    ["Burial Shroud", outfitShroud],
  ],
  eyes: [
    ["Hollow Glow", eyesHollowGlow],
    ["Green Candles", () => eyesCandles(true)],
    ["Red Candles", () => eyesCandles(false)],
    ["Laser Shades", eyesLaserShades],
    ["Rekt", eyesRekt],
  ],
  mouth: [
    ["Obol Coin", mouthObol],
    ["Cigar", mouthCigar],
    ["Mask", mouthMask],
    ["Gold Grin", mouthGoldGrin],
    ["Wail", mouthWail],
  ],
  head: [
    ["Laurel", headLaurel],
    ["Greek Helm", headGreekHelm],
    ["Headset", headHeadset],
    ["Bucket Hat", headBucketHat],
    ["Charon Hood", headCharonHood],
    ["Asphodel Crown", headAsphodel],
  ],
  item: [
    ["Chart Scroll", itemChartScroll],
    ["Lyre", itemLyre],
    ["Cracked Phone", itemCrackedPhone],
    ["Labrys", itemLabrys],
    ["Oil Lamp", itemOilLamp],
    ["Obol Pouch", itemObolPouch],
  ],
};

const ORDER = ["background", "aura", "body", "outfit", "eyes", "mouth", "head", "item"];

/**
 * Trait rules the renderer must apply when deriving indices from a seed:
 * - the aura index is the tier index (aura 0 "None" is fully transparent);
 * - the Gold body only appears for tier >= minTier; a lower-tier roll of it
 *   uses fallbackIndex instead;
 * - the obol coin is the signature mouth trait.
 */
const RULES = {
  auraIndexEqualsTier: true,
  auraNoneIndex: 0,
  goldBody: { layer: "body", index: 3, minTier: 3, fallbackIndex: 0 },
  obol: { layer: "mouth", index: 0 },
};

function toPng(cv) {
  return sharp(Buffer.from(cv.d), { raw: { width: S, height: S, channels: 4 } })
    .png({ compressionLevel: 9, adaptiveFiltering: false, palette: false })
    .toBuffer();
}

async function main() {
  const manifest = { size: S, order: ORDER, counts: {}, names: {} };
  let n = 0;
  for (const layer of ORDER) {
    const variants = LAYERS[layer];
    manifest.counts[layer] = variants.length;
    manifest.names[layer] = variants.map(([name]) => name);
    const dir = join(OUT_DIR, layer);
    mkdirSync(dir, { recursive: true });
    for (let i = 0; i < variants.length; i++) {
      const cv = variants[i][1]();
      if (layer === "background") {
        for (let p = 3; p < cv.d.length; p += 4) {
          if (cv.d[p] !== 255) throw new Error(`background ${i} has a non-opaque pixel`);
        }
      }
      writeFileSync(join(dir, `${i}.png`), await toPng(cv));
      n++;
    }
  }
  // counts and names are keyed in compositing order (filled in the loop above)
  manifest.rules = RULES;
  writeFileSync(join(ART_DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log(`built ${n} layers into web/public/layers and art/manifest.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
